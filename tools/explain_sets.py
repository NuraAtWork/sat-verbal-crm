"""Пишет разборы к вопросам сетов через Claude API и собирает файл импорта с объяснениями.

Запуск:
    python tools/explain_sets.py run    <import.json> <рабочая папка> [--sample N] [--direct]
    python tools/explain_sets.py report <import.json> <рабочая папка>
    python tools/explain_sets.py build  <import.json> <рабочая папка> <выходной -import.json>

<import.json> — файл импорта с questionSets[] (tools/parse_sets.py, tools/parse_tests.py). Ключ берётся из файла;
модель его объясняет и только помечает сомнение (key_check = doubt), ключи не меняются. Вопросы, у которых уже есть
объяснение (например, из ключа теста), не отправляются, а build оставляет эти объяснения как есть.
Файл должен совпадать с базой: импорт перезаписывает сет целиком (вопросы, ключ, название, модули).

run     — отправляет ещё не разобранные вопросы. По умолчанию пакетом (Message Batches API, вдвое дешевле, обычно
          до часа): ждёт окончания, сохраняет ответы и печатает расход. Повторный запуск дошлёт то, что не удалось,
          или дождётся уже отправленного пакета. --direct — по одному запросу сразу (для пробы), --sample N —
          только N вопросов, равномерно по всему файлу.
report  — сомнения в ключе, метки ловушек и расход.
build   — файл для «Данные → Добавить из файла»: те же сеты + explanations (HTML) у разобранных вопросов.

Доступ: ant auth login (или переменная ANTHROPIC_API_KEY). Рабочая папка хранит results.jsonl (ответы модели,
за них уже заплачено), failures.jsonl и state.json. НЕ коммитить ни её, ни выходной JSON: там вопросы и ключи.
"""
import argparse
import html
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import anthropic
import lxml.html

sys.stdout.reconfigure(encoding='utf-8')

MODEL = 'claude-opus-5-6'
EFFORT = 'medium'
MAX_TOKENS = 16000
# $ за 1M токенов (Opus 5.6): вход, запись в кеш, чтение из кеша, выход. Пакет — половина.
PRICE = {'input': 4.0, 'cache_write': 5.0, 'cache_read': 0.2, 'output': 20.0}

SKILL_NAMES = {
    'boundaries': 'Boundaries',
    'central-ideas': 'Central Ideas and Details',
    'evidence-textual': 'Command of Evidence: Textual',
    'evidence-quant': 'Command of Evidence: Quantitative',
    'cross-text': 'Cross-Text Connections',
    'form-structure-sense': 'Form, Structure, and Sense',
    'inferences': 'Inferences',
    'rhetorical-synthesis': 'Rhetorical Synthesis',
    'text-structure': 'Text Structure and Purpose',
    'transitions': 'Transitions',
    'words-in-context': 'Words in Context',
}

# Метки ловушек: id → (название для ученика, когда ставить). id пишется в data-trap строки варианта.
TRAPS = {
    'unsupported': ('Нет в тексте', 'звучит правдоподобно, но текст этого не говорит'),
    'opposite': ('Наоборот', 'противоречит тексту'),
    'too-strong': ('Слишком сильно', 'крайнее или слишком общее утверждение, а текст говорит осторожнее'),
    'half-right': ('Наполовину верно', 'часть варианта совпадает с текстом, а часть — нет'),
    'off-target': ('Не то, что спрашивают', 'может быть верно по тексту, но не делает того, что просит задание: '
                   'не главная мысль, не подтверждает нужное утверждение, не достигает цели'),
    'wrong-meaning': ('Не то значение', 'слово или фраза не подходит по смыслу или тону в этом контексте'),
    'wrong-relation': ('Не та связь', 'неверная логическая связь между частями текста: связка, роль предложения'),
    'data-misread': ('Не те данные', 'неверно прочитаны график или таблица, или вывод не следует из данных'),
    'punctuation': ('Пунктуация', 'ошибка в границе предложения или в знаках препинания'),
    'grammar': ('Грамматика', 'ошибка в согласовании, времени, форме слова или конструкции'),
}

SYSTEM = f"""Ты — опытный репетитор SAT Reading & Writing. Твои ученики — русскоязычные школьники 15–17 лет, они \
готовятся к цифровому SAT. Ты пишешь разбор к вопросу из банка: ученик видит его после сдачи сета, рядом с вопросом, \
где отмечены его ответ и верный.

Тебе дан вопрос (текст, задание, варианты A–D), навык, сложность и верный ответ из ключа. Графики и таблицы, \
вставленные картинкой, приложены к вопросу; в тексте на их месте стоит [Рисунок N].

Что написать:
- key_check — "agree", если согласен с ключом, или "doubt", если считаешь, что верен другой вариант. При сомнении \
коротко объясни его в key_note (иначе key_note — пустая строка), а разбор всё равно пиши под ключ.
- explanation — почему верен ответ: 1–3 предложения. Опирайся на конкретные слова текста (короткие цитаты \
по-английски в кавычках) и покажи ход мысли, которым ученик мог бы найти ответ сам. Не пересказывай текст целиком.
- options — по одному элементу на каждый из трёх неверных вариантов: letter, метка ловушки trap и why — одно \
предложение о том, что именно в этом варианте не так относительно текста или правила.

Пиши по-русски, просто и по делу, на «ты», как репетитор на занятии. Английские слова — только цитаты из текста и \
вариантов. Без вступлений вроде «Давай разберём», без markdown и HTML — обычный текст.

Метки ловушек (выбери одну, самую точную):
""" + '\n'.join(f'- {k} — {name}: {hint}.' for k, (name, hint) in TRAPS.items())

SCHEMA = {
    'type': 'object',
    'properties': {
        'key_check': {'type': 'string', 'enum': ['agree', 'doubt']},
        'key_note': {'type': 'string'},
        'explanation': {'type': 'string'},
        'options': {
            'type': 'array',
            'items': {
                'type': 'object',
                'properties': {
                    'letter': {'type': 'string', 'enum': ['A', 'B', 'C', 'D']},
                    'trap': {'type': 'string', 'enum': list(TRAPS)},
                    'why': {'type': 'string'},
                },
                'required': ['letter', 'trap', 'why'],
                'additionalProperties': False,
            },
        },
    },
    'required': ['key_check', 'key_note', 'explanation', 'options'],
    'additionalProperties': False,
}


# --- вопросы -----------------------------------------------------------------------------------------------------

IMG_SRC = re.compile(r'^data:(image/(?:png|jpeg|gif|webp));base64,(.+)$', re.S)


def to_prompt_html(fragment, images):
    """HTML вопроса без лишних атрибутов: подчёркивание → <u>, SVG графиков — как есть.
    Картинки (графики и таблицы тестов из PDF) уходят в images, в тексте вместо них — [Рисунок N]."""
    if not fragment.strip():
        return ''
    root = lxml.html.fragment_fromstring(fragment, create_parent='div')
    for img in list(root.iter('img')):
        m = IMG_SRC.match(img.get('src') or '')
        if m:
            images.append({'type': 'image', 'source': {'type': 'base64', 'media_type': m.group(1), 'data': m.group(2)}})
            label = f'[Рисунок {len(images)}]'
        else:
            label = '[рисунок не передан]'
        img.tag = 'span'
        img.attrib.clear()
        img.text = label
    for el in root.iter():
        if not isinstance(el.tag, str):
            continue
        tag = el.tag.lower().split('}')[-1]
        in_svg = tag == 'svg' or any(
            isinstance(a.tag, str) and a.tag.lower().split('}')[-1] == 'svg' for a in el.iterancestors())
        if in_svg:
            continue
        style = (el.get('style') or '').replace(' ', '').lower()
        if 'text-decoration:underline' in style:
            el.tag = 'u'
        for name in list(el.attrib):
            if name.lower() not in ('colspan', 'rowspan'):
                del el.attrib[name]
    out = lxml.html.tostring(root, encoding='unicode')
    out = re.sub(r'^<div>|</div>$', '', out)
    out = re.sub(r'<(/?)span>', '', out)  # пустые span после чистки
    out = re.sub(r'(_{3,})\s*blank\b', r'\1', out)  # подпись пропуска для экранных дикторов
    return out.strip()


def existing_explanation(s, i):
    ex = s.get('explanations') or []
    return (ex[i] or '').strip() if i < len(ex) else ''


def items_of(sets):
    """Вопросы без объяснения; готовые объяснения (например, из ключа теста) не трогаем."""
    out = []
    for s in sets:
        for i, q in enumerate(s['questions']):
            if existing_explanation(s, i):
                continue
            out.append({'cid': f"{s['id'].replace('-', '')}_{i}", 'set': s, 'i': i, 'q': q, 'key': s['answers'][i]})
    return out


def skill_name(s, q):
    if 'skill' in q:  # вопрос теста: навык свой, пусто — не определён
        skill_id = q['skill'] or ''
    else:  # сет банка: навык сета (у Command of Evidence их два)
        skills = s.get('skills') or []
        skill_id = skills[0] if len(skills) == 1 else ''
        if set(skills) == {'evidence-textual', 'evidence-quant'}:
            return 'Command of Evidence (Textual or Quantitative)'
    return SKILL_NAMES.get(skill_id, skill_id) or 'не указан'


def user_message(it):
    """Текст вопроса и картинки к нему (если есть)."""
    s, q = it['set'], it['q']
    images = []
    stimulus = to_prompt_html(q['stimulus'], images)
    stem = to_prompt_html(q['stem'], images)
    choices = '\n'.join(f"{c['letter']}) {to_prompt_html(c['html'], images)}" for c in q['choices'])
    text = (
        f"Навык: {skill_name(s, q)}\nСложность: {q.get('difficulty') or '—'}\n\n"
        f"Текст:\n{stimulus}\n\n"
        f"Задание: {stem}\n\n"
        f"Варианты:\n{choices}\n\n"
        f"Верный ответ (ключ): {it['key']}"
    )
    return text, images


def request_params(it):
    text, images = user_message(it)
    content = [*images, {'type': 'text', 'text': text}] if images else text
    return {
        'model': MODEL,
        'max_tokens': MAX_TOKENS,
        'output_config': {'effort': EFFORT, 'format': {'type': 'json_schema', 'schema': SCHEMA}},
        'system': [{'type': 'text', 'text': SYSTEM, 'cache_control': {'type': 'ephemeral'}}],
        'messages': [{'role': 'user', 'content': content}],
    }


# --- ответы ------------------------------------------------------------------------------------------------------

def parse_message(msg, key):
    """Ответ модели → dict или текст ошибки."""
    if msg.stop_reason != 'end_turn':
        return None, f'stop_reason={msg.stop_reason}'
    texts = [b.text for b in msg.content if b.type == 'text']
    if not texts:
        return None, 'нет текста'
    try:
        data = json.loads(texts[-1])
    except json.JSONDecodeError as e:
        return None, f'JSON: {e}'
    wrong = sorted({'A', 'B', 'C', 'D'} - {key})
    opts = data.get('options') or []
    if sorted(o.get('letter') for o in opts) != wrong:
        return None, f"варианты {[o.get('letter') for o in opts]} вместо {wrong}"
    if not str(data.get('explanation', '')).strip() or any(not str(o.get('why', '')).strip() for o in opts):
        return None, 'пустой текст'
    if any(o.get('trap') not in TRAPS for o in opts):
        return None, 'неизвестная ловушка'
    return data, None


def usage_of(msg):
    u = msg.usage
    return {
        'input': u.input_tokens or 0,
        'cache_write': getattr(u, 'cache_creation_input_tokens', 0) or 0,
        'cache_read': getattr(u, 'cache_read_input_tokens', 0) or 0,
        'output': u.output_tokens or 0,
    }


def cost_of(usage, batch):
    c = sum(usage.get(k, 0) * PRICE[k] for k in PRICE) / 1e6
    return c / 2 if batch else c


def load_jsonl(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding='utf-8') as f:
        return [json.loads(line) for line in f if line.strip()]


def append_jsonl(path, rows):
    with open(path, 'a', encoding='utf-8') as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


class Work:
    def __init__(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.results_path = os.path.join(folder, 'results.jsonl')
        self.failures_path = os.path.join(folder, 'failures.jsonl')
        self.state_path = os.path.join(folder, 'state.json')

    def results(self):
        return {r['cid']: r for r in load_jsonl(self.results_path)}

    def state(self):
        if os.path.exists(self.state_path):
            return json.load(open(self.state_path, encoding='utf-8'))
        return {'batches': []}

    def save_state(self, st):
        json.dump(st, open(self.state_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


def record(work, it, msg, batch):
    usage = usage_of(msg)
    data, err = parse_message(msg, it['key'])
    row = {'cid': it['cid'], 'set_id': it['set']['id'], 'i': it['i'], 'key': it['key'], 'usage': usage,
           'batch': batch, 'model': msg.model, 'at': now()}
    if err:
        append_jsonl(work.failures_path, [{**row, 'error': err}])
        return False, cost_of(usage, batch)
    append_jsonl(work.results_path, [{**row, 'data': data}])
    return True, cost_of(usage, batch)


# --- run ---------------------------------------------------------------------------------------------------------

def pick_sample(items, n):
    if n >= len(items):
        return items
    step = len(items) / n
    return [items[int(k * step + step / 2)] for k in range(n)]


def run_direct(client, work, todo):
    ok = spent = 0

    def one(it):
        try:
            return it, client.messages.create(**request_params(it)), None
        except anthropic.APIError as e:
            return it, None, f'{type(e).__name__}: {e}'

    with ThreadPoolExecutor(max_workers=4) as pool:
        for it, msg, api_err in pool.map(one, todo):
            if api_err:
                append_jsonl(work.failures_path, [{'cid': it['cid'], 'error': api_err, 'batch': False, 'at': now()}])
                print(f"  {it['set']['title']} · вопрос {it['i'] + 1}: {api_err}")
                if isinstance(api_err, str) and api_err.startswith(('AuthenticationError', 'PermissionDenied')):
                    break
                continue
            good, c = record(work, it, msg, batch=False)
            ok += good
            spent += c
            print(f"  {it['set']['title']} · вопрос {it['i'] + 1}: {'готово' if good else 'ошибка'} (${c:.3f})")
    print(f'Готово {ok} из {len(todo)}, потрачено ≈ ${spent:.2f}')


def run_batch(client, work, todo, by_cid):
    st = work.state()
    current = st.get('current')
    if current:
        print(f"Жду уже отправленный пакет {current['id']} ({len(current['cids'])} вопросов)")
    else:
        if not todo:
            print('Нечего отправлять: все вопросы разобраны.')
            return
        requests = [{'custom_id': it['cid'], 'params': request_params(it)} for it in todo]
        batch = client.messages.batches.create(requests=requests)
        current = {'id': batch.id, 'cids': [it['cid'] for it in todo], 'created': now()}
        st['current'] = current
        work.save_state(st)
        print(f'Отправлен пакет {batch.id}: {len(todo)} вопросов')

    while True:
        batch = client.messages.batches.retrieve(current['id'])
        rc = batch.request_counts
        print(f'  {datetime.now():%H:%M} {batch.processing_status}: в работе {rc.processing}, готово {rc.succeeded}, '
              f'ошибок {rc.errored}', flush=True)
        if batch.processing_status == 'ended':
            break
        time.sleep(60)

    ok = failed = 0
    spent = 0.0
    done = set(work.results())
    for res in client.messages.batches.results(current['id']):
        it = by_cid.get(res.custom_id)
        if not it or res.custom_id in done:
            continue
        if res.result.type == 'succeeded':
            good, c = record(work, it, res.result.message, batch=True)
            ok += good
            failed += not good
            spent += c
        else:
            err = res.result.type
            if res.result.type == 'errored':
                err = f'errored: {res.result.error.error.type}: {res.result.error.error.message}'
            append_jsonl(work.failures_path, [{'cid': res.custom_id, 'error': err, 'batch': True, 'at': now()}])
            failed += 1
    st['batches'].append({**current, 'ended': now(), 'ok': ok, 'failed': failed, 'cost': round(spent, 2)})
    st.pop('current', None)
    work.save_state(st)
    print(f'Пакет закрыт: готово {ok}, не удалось {failed}, потрачено ≈ ${spent:.2f}')
    if failed:
        print('Не удавшиеся вопросы уйдут при следующем запуске run.')


def cmd_run(args):
    sets = json.load(open(args.input, encoding='utf-8'))['questionSets']
    items = items_of(sets)
    by_cid = {it['cid']: it for it in items}
    if len(by_cid) != len(items):
        sys.exit('Повторяющиеся id сетов во входном файле')
    pool = pick_sample(items, args.sample) if args.sample else items
    work = Work(args.work)
    done = work.results()
    todo = [it for it in pool if it['cid'] not in done]
    print(f'Вопросов: {len(pool)}, уже разобрано: {len(pool) - len(todo)}, отправить: {len(todo)}')
    client = anthropic.Anthropic()
    if args.direct:
        run_direct(client, work, todo)
    else:
        run_batch(client, work, todo, by_cid)


# --- report / build ----------------------------------------------------------------------------------------------

def cmd_report(args):
    sets = json.load(open(args.input, encoding='utf-8'))['questionSets']
    items = items_of(sets)
    work = Work(args.work)
    res = work.results()
    total = {k: 0 for k in PRICE}
    spent = 0.0
    traps = {}
    doubts = []
    for it in items:
        r = res.get(it['cid'])
        if not r:
            continue
        for k in PRICE:
            total[k] += r['usage'].get(k, 0)
        spent += cost_of(r['usage'], r.get('batch', True))
        for o in r['data']['options']:
            traps[o['trap']] = traps.get(o['trap'], 0) + 1
        if r['data']['key_check'] == 'doubt':
            doubts.append((it, r['data']['key_note']))
    fails = load_jsonl(work.failures_path)
    spent += sum(cost_of(f['usage'], f.get('batch', True)) for f in fails if 'usage' in f)
    n = len([it for it in items if it['cid'] in res])
    print(f'Разобрано {n} из {len(items)}. Неудачных ответов за всё время: {len(fails)}.')
    print(f"Токены: вход {total['input']:,}, кеш {total['cache_read']:,}/{total['cache_write']:,}, "
          f"выход {total['output']:,}. Потрачено ≈ ${spent:.2f}" + (f' (≈ ${spent / n:.4f} за вопрос)' if n else ''))
    print('\nЛовушки:')
    for k, v in sorted(traps.items(), key=lambda kv: -kv[1]):
        print(f'  {TRAPS[k][0]:<24}{v}')
    print(f'\nСомнения в ключе: {len(doubts)}')
    for it, note in doubts:
        print(f"  {it['set']['title']} · вопрос {it['i'] + 1} (ключ {it['key']}): {note}")


def explanation_html(data, key):
    e = html.escape
    lines = [f'<p class="ex-main"><strong>Ответ {key}.</strong> {e(data["explanation"].strip())}</p>', '<ul class="ex-opts">']
    for o in sorted(data['options'], key=lambda o: o['letter']):
        name = TRAPS[o['trap']][0]
        lines.append(f'<li data-letter="{o["letter"]}" data-trap="{o["trap"]}"><strong>{o["letter"]}</strong> '
                     f'<span class="ex-trap">{e(name)}</span> {e(o["why"].strip())}</li>')
    lines.append('</ul>')
    return ''.join(lines)


def cmd_build(args):
    src = json.load(open(args.input, encoding='utf-8'))
    work = Work(args.work)
    res = work.results()
    out_sets = []
    n = kept = missing = 0
    doubts = []
    for s in src['questionSets']:
        expl = []
        for i in range(len(s['questions'])):
            old = existing_explanation(s, i)
            r = res.get(f"{s['id'].replace('-', '')}_{i}")
            if old:  # готовое объяснение остаётся как было (импорт перезаписывает сет целиком)
                expl.append(s['explanations'][i])
                kept += 1
            elif r and r['data']['key_check'] == 'doubt' and not args.keep_doubt:
                # разбор защищал бы, возможно, неверный ключ: сначала решить с ключом, потом перегенерировать
                expl.append('')
                doubts.append(f"{s['title']} · вопрос {i + 1} (ключ {s['answers'][i]})")
            elif r:
                expl.append(explanation_html(r['data'], s['answers'][i]))
                n += 1
            else:
                expl.append('')
                missing += 1
        if any(expl):
            out_sets.append({**s, 'explanations': expl})
    out = {'version': 1, 'students': [], 'lessons': [], 'scores': [], 'materials': [], 'questionSets': out_sets}
    json.dump(out, open(args.output, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(out_sets)} сетов: новых объяснений {n}, сохранено готовых {kept}, без объяснения {missing} → {args.output}')
    if doubts:
        print(f'Без объяснения из-за сомнения в ключе ({len(doubts)}; --keep-doubt — взять как есть):')
        for d in doubts:
            print('  ' + d)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('run')
    r.add_argument('input')
    r.add_argument('work')
    r.add_argument('--sample', type=int, default=0)
    r.add_argument('--direct', action='store_true')
    r.set_defaults(fn=cmd_run)
    rep = sub.add_parser('report')
    rep.add_argument('input')
    rep.add_argument('work')
    rep.set_defaults(fn=cmd_report)
    b = sub.add_parser('build')
    b.add_argument('input')
    b.add_argument('work')
    b.add_argument('output')
    b.add_argument('--keep-doubt', action='store_true', help='брать и ответы с сомнением в ключе')
    b.set_defaults(fn=cmd_build)
    args = p.parse_args()
    args.fn(args)


if __name__ == '__main__':
    main()
