"""Читаемые HTML-версии пробных тестов из файла импорта (выход tools/parse_tests.py).

Запуск: python tools/test_html.py <файл импорта .json> <папка для HTML>

Каждый тест (questionSets[] с kind = 'test') -> отдельный самодостаточный HTML: вопросы по модулям,
ключ ответов в конце, объяснения (если есть). Сверху переключатели: «Ответы» (подсветить верный вариант и
показать объяснение), «Навыки» (подпись навыка у вопроса), «Ключ в конце» (выключить — печать для ученика).
Картинки уже встроены в HTML вопросов (data:image/png), интернет для просмотра не нужен.
НЕ коммитить полученные HTML: в них вопросы и ключи, а репозиторий публичный.
"""
import html
import json
import os
import re
import sys

sys.stdout.reconfigure(encoding='utf-8')

SKILLS = {
    'words-in-context': 'Words in Context',
    'text-structure': 'Text Structure and Purpose',
    'cross-text': 'Cross-Text Connections',
    'central-ideas': 'Central Ideas and Details',
    'evidence-textual': 'Command of Evidence: Textual',
    'evidence-quant': 'Command of Evidence: Quantitative',
    'inferences': 'Inferences',
    'boundaries': 'Boundaries',
    'form-structure-sense': 'Form, Structure, and Sense',
    'rhetorical-synthesis': 'Rhetorical Synthesis',
    'transitions': 'Transitions',
}

CSS = """
:root{--bg:#f6f6f9;--paper:#fff;--fg:#1d1d26;--muted:#6b6b7b;--line:#e4e4ec;--accent:#5b5bd6;--accent-soft:#eeeefc;
--ok:#1f8a4c;--ok-soft:#e8f6ee;--warn-soft:#fff6e0}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:64px}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 Inter,'Segoe UI',system-ui,-apple-system,sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:28px 20px 80px}
header.top{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:22px 26px;margin-bottom:18px}
.kicker{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);font-weight:600}
h1{font-size:24px;line-height:1.25;margin:6px 0 4px}
.sub{color:var(--muted);margin:0}
.bar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;background:rgba(246,246,249,.92);
backdrop-filter:blur(6px);padding:10px 4px;margin-bottom:8px;border-bottom:1px solid var(--line)}
.bar nav{display:flex;gap:6px;flex-wrap:wrap}
.bar nav a{color:var(--accent);text-decoration:none;font-weight:600;font-size:13px;padding:4px 10px;border-radius:999px;background:var(--accent-soft)}
.bar label{font-size:13px;color:var(--fg);display:inline-flex;gap:6px;align-items:center;cursor:pointer;user-select:none}
.bar input{accent-color:var(--accent)}
.bar button{margin-left:auto;font:inherit;font-size:13px;border:1px solid var(--line);background:var(--paper);border-radius:8px;padding:5px 12px;cursor:pointer}
section.module>h2{font-size:18px;margin:28px 0 12px;display:flex;align-items:baseline;gap:10px}
section.module>h2 span{font-size:13px;font-weight:500;color:var(--muted)}
article.q{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:18px 22px 16px;margin:12px 0;page-break-inside:avoid}
.qhead{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.num{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:26px;padding:0 8px;border-radius:7px;background:var(--fg);color:#fff;font-weight:700;font-size:13px}
.skill{display:none;font-size:12px;color:var(--muted);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:2px 10px}
body.show-skills .skill{display:inline-block}
.stim,.stem,.choices{font-family:Georgia,'Noto Serif','Times New Roman',serif;font-size:16px}
.stim p{margin:0 0 10px}
.stim ul{margin:0 0 10px;padding-left:22px}
.stim li{margin:2px 0}
.stim table{border-collapse:collapse;margin:10px 0 12px;font:13px/1.4 Inter,'Segoe UI',system-ui,sans-serif;width:100%}
.stim th,.stim td{border:1px solid #c9c9d6;padding:5px 8px;text-align:center}
.stim th{background:#f1f1f6}
figure{margin:10px 0 12px;text-align:center}
figure img{max-width:100%;border:1px solid var(--line);border-radius:8px}
figcaption{font:12px/1.4 Inter,'Segoe UI',sans-serif;color:var(--muted);margin-top:4px}
.stem{font-weight:700;margin:12px 0 10px}
.stem p{margin:0}
ol.choices{list-style:none;margin:0;padding:0}
ol.choices li{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--line);border-radius:9px;padding:8px 12px;margin:6px 0}
ol.choices .l{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;
border:1.5px solid #9a9aab;font:700 12px/1 Inter,'Segoe UI',sans-serif;margin-top:1px}
ol.choices li>div p{margin:0}
body.show-answers ol.choices li.correct{border-color:var(--ok);background:var(--ok-soft)}
body.show-answers ol.choices li.correct .l{background:var(--ok);border-color:var(--ok);color:#fff}
.expl{display:none;margin-top:10px;padding:10px 12px;border-radius:9px;background:var(--accent-soft);font-size:14px}
.expl b{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--accent);margin-bottom:2px}
body.show-answers .expl{display:block}
section.key{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:18px 22px;margin-top:28px;page-break-before:always}
section.key h2{font-size:18px;margin:0 0 8px}
section.key h3{font-size:14px;margin:14px 0 6px;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px}
.grid a{display:flex;justify-content:space-between;border:1px solid var(--line);border-radius:7px;padding:4px 9px;color:var(--fg);text-decoration:none;font-size:13px}
.grid a b{color:var(--ok)}
body.hide-key section.key{display:none}
footer{color:var(--muted);font-size:12px;margin-top:26px;line-height:1.5}
@media print{body{background:#fff;font-size:13px}.wrap{max-width:none;padding:0}.bar{display:none}header.top,article.q,section.key{border-color:#ccc}
.stim,.stem,.choices{font-size:13.5px}article.q{padding:12px 14px}}
"""

JS = """
const b=document.body;
for(const [id,cls,inv] of [['t-ans','show-answers',0],['t-skill','show-skills',0],['t-key','hide-key',1]]){
  const el=document.getElementById(id);
  const apply=()=>b.classList.toggle(cls,inv?!el.checked:el.checked);
  el.addEventListener('change',apply);apply();
}
"""


def esc(s):
    return html.escape(s, quote=True)


def plural(n, one, few, many):
    n10, n100 = n % 10, n % 100
    if n10 == 1 and n100 != 11:
        return one
    if 2 <= n10 <= 4 and not 12 <= n100 <= 14:
        return few
    return many


def file_name(title):
    name = re.sub(r'[\\/:*?"<>|]', '', title.replace(' · ', ' - ')).strip()
    return name + '.html'


DEFAULT_FOOTNOTE = 'Текст перенесён из PDF автоматически — при спорном ответе сверяйтесь с оригиналом.'


def render(test, source='', footnote=DEFAULT_FOOTNOTE):
    mods = test.get('modules') or [{'title': 'Модуль 1', 'count': len(test['questions']), 'minutes': 32}]
    qs, answers = test['questions'], test['answers']
    expl = test.get('explanations') or [''] * len(qs)
    n = len(qs)
    minutes = {m['minutes'] for m in mods}
    meta = f"{n} {plural(n, 'вопрос', 'вопроса', 'вопросов')} · {len(mods)} {plural(len(mods), 'модуль', 'модуля', 'модулей')}"
    if len(minutes) == 1:
        meta += f' по {minutes.pop()} мин'
    count = f"{n} {plural(n, 'вопрос', 'вопроса', 'вопросов')}"
    has_expl = any(e for e in expl)
    nav = ''.join(f'<a href="#m{i + 1}">{esc(m["title"] or f"Модуль {i + 1}")}</a>' for i, m in enumerate(mods))
    nav += '<a href="#key">Ключ</a>'
    body, key, start = [], [], 0
    for mi, m in enumerate(mods):
        title = m['title'] or f'Модуль {mi + 1}'
        body.append(f'<section class="module" id="m{mi + 1}"><h2>{esc(title)}'
                    f'<span>{m["count"]} {plural(m["count"], "вопрос", "вопроса", "вопросов")} · {m["minutes"]} мин</span></h2>')
        cells = []
        for k in range(m['count']):
            i = start + k
            if i >= n:
                break
            q, a = qs[i], answers[i] if i < len(answers) else ''
            qid = f'm{mi + 1}-{k + 1}'
            skill = SKILLS.get(q.get('skill') or '', 'навык не определён')
            choices = ''.join(
                f'<li class="{"correct" if c["letter"] == a else ""}"><span class="l">{esc(c["letter"])}</span>'
                f'<div>{c["html"]}</div></li>' for c in q['choices'])
            ex = expl[i] if i < len(expl) else ''
            ex_html = f'<div class="expl"><b>Объяснение · ответ {esc(a)}</b>{ex}</div>' if ex else \
                f'<div class="expl"><b>Ответ {esc(a)}</b></div>'
            body.append(f'<article class="q" id="{qid}"><div class="qhead"><span class="num">{k + 1}</span>'
                        f'<span class="skill">{esc(skill)}</span></div>'
                        f'<div class="stim">{q["stimulus"]}</div><div class="stem">{q["stem"]}</div>'
                        f'<ol class="choices">{choices}</ol>{ex_html}</article>')
            cells.append(f'<a href="#{qid}"><span>{k + 1}</span><b>{esc(a)}</b></a>')
        body.append('</section>')
        key.append(f'<h3>{esc(title)}</h3><div class="grid">{"".join(cells)}</div>')
        start += m['count']
    note = 'Объяснения — под вопросами (включите «Ответы»).' if has_expl else ''
    src = f'Источник: {esc(source)}. ' if source else ''
    return f"""<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(test['title'])}</title><style>{CSS}</style></head>
<body><div class="wrap">
<header class="top"><div class="kicker">Пробный тест SAT · Reading and Writing</div><h1>{esc(test['title'])}</h1>
<p class="sub">{esc(test['subtitle']) + ' · ' + count if test.get('subtitle') else meta}</p></header>
<div class="bar"><nav>{nav}</nav>
<label><input type="checkbox" id="t-ans">Ответы</label>
<label><input type="checkbox" id="t-skill">Навыки</label>
<label><input type="checkbox" id="t-key" checked>Ключ в конце</label>
<button type="button" onclick="print()">Печать</button></div>
{''.join(body)}
<section class="key" id="key"><h2>Ключ ответов</h2>{''.join(key)}</section>
<footer>{src}{esc(footnote)} {note}</footer>
</div><script>{JS}</script></body></html>
"""


def main():
    src, out_dir = sys.argv[1], sys.argv[2]
    data = json.load(open(src, encoding='utf-8'))
    # source / footnote — служебные поля материала (CRM их не читает): имя исходного файла и подпись внизу
    mats = {m.get('setId'): m for m in data.get('materials', [])}
    os.makedirs(out_dir, exist_ok=True)
    for t in data.get('questionSets', []):
        if t.get('kind') != 'test':
            continue
        m = mats.get(t['id'], {})
        path = os.path.join(out_dir, file_name(t['title']))
        with open(path, 'w', encoding='utf-8') as f:
            f.write(render(t, t.get('source') or m.get('source', ''), m.get('footnote') or DEFAULT_FOOTNOTE))
        print(path)


if __name__ == '__main__':
    main()
