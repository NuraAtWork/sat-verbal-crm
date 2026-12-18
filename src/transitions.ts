import { rng, shuffled } from './vocab'

// Навык Transitions в тренере грамматики: какие связи бывают между частями текста и какими словами
// их показывают. Разбор банка (135 вопросов, 18.12.2026): в каждом вопросе четыре варианта с разными
// связями, у верного ответа синонимов среди неверных не бывает, а близкие связи (противопоставление и
// «вопреки», пример и уточнение) в одном вопросе не встречаются. Поэтому навык = (1) понять, что делает
// текст после пропуска, (2) знать, какую связь даёт слово. Упражнения на слова собираются из этого словаря.

export interface Relation {
  id: string
  /** Короткое название группы: «Следствие» */
  name: string
  /** Шаг 1 упражнения: что делает текст после пропуска */
  label: string
  /** Близкие связи — их не ставят вариантами в одно упражнение (как на SAT) */
  cluster: string
}

export const RELATIONS: Relation[] = [
  { id: 'cause', name: 'Следствие', label: 'Делает вывод или называет следствие сказанного', cluster: 'cause' },
  { id: 'contrast', name: 'Противопоставление', label: 'Противопоставляет: другой случай, другая сторона', cluster: 'turn' },
  { id: 'despite', name: 'Вопреки', label: 'Идёт вопреки сказанному: «и всё же…»', cluster: 'turn' },
  { id: 'concede', name: 'Уступка', label: 'Признаёт очевидное, прежде чем возразить', cluster: 'turn' },
  { id: 'example', name: 'Пример', label: 'Приводит пример общей мысли', cluster: 'detail' },
  { id: 'specify', name: 'Уточнение', label: 'Уточняет: то же самое, но конкретнее', cluster: 'detail' },
  { id: 'restate', name: 'Пересказ', label: 'Пересказывает сказанное другими словами', cluster: 'detail' },
  { id: 'addition', name: 'Добавление', label: 'Добавляет ещё один факт или довод того же ряда', cluster: 'alike' },
  { id: 'similar', name: 'Сходство', label: 'Описывает похожий случай', cluster: 'alike' },
  { id: 'emphasis', name: 'Усиление', label: 'Подтверждает и усиливает сказанное', cluster: 'emphasis' },
  { id: 'instead', name: 'Замена', label: 'Говорит, как на самом деле: «не то, а это»', cluster: 'replace' },
  { id: 'alternative', name: 'Альтернатива', label: 'Предлагает другой возможный вариант', cluster: 'replace' },
  { id: 'sequence', name: 'Время', label: 'Называет следующий или предыдущий шаг во времени', cluster: 'time' },
  { id: 'conclusion', name: 'Итог', label: 'Подводит итог или говорит, чем всё закончилось', cluster: 'end' },
  { id: 'purpose', name: 'Цель', label: 'Говорит, что сделали ради этой цели', cluster: 'purpose' },
  { id: 'fitting', name: 'Уместность', label: 'Отмечает, что это уместно, «как и подобает»', cluster: 'fitting' },
]

const BY_ID = new Map(RELATIONS.map((r) => [r.id, r]))
export const relation = (id: string | undefined): Relation | undefined => (id ? BY_ID.get(id) : undefined)

export interface TransitionWord {
  text: string
  rel: string
  /** Перевод и оттенок по-русски */
  ru: string
}

/** Слова-связки, которые встречаются в вариантах SAT, по группам. */
export const WORDS: TransitionWord[] = [
  { text: 'therefore', rel: 'cause', ru: 'поэтому' },
  { text: 'thus', rel: 'cause', ru: 'таким образом, поэтому' },
  { text: 'hence', rel: 'cause', ru: 'отсюда, поэтому' },
  { text: 'consequently', rel: 'cause', ru: 'следовательно' },
  { text: 'as a result', rel: 'cause', ru: 'в результате' },
  { text: 'accordingly', rel: 'cause', ru: 'соответственно, поэтому' },
  { text: 'for this reason', rel: 'cause', ru: 'по этой причине' },
  { text: 'as such', rel: 'cause', ru: 'поэтому, в силу этого' },

  { text: 'however', rel: 'contrast', ru: 'однако' },
  { text: 'by contrast', rel: 'contrast', ru: 'напротив, в отличие от этого' },
  { text: 'in contrast', rel: 'contrast', ru: 'в отличие от этого' },
  { text: 'conversely', rel: 'contrast', ru: 'и наоборот' },
  { text: 'on the other hand', rel: 'contrast', ru: 'с другой стороны' },
  { text: 'by comparison', rel: 'contrast', ru: 'для сравнения' },
  { text: 'meanwhile', rel: 'contrast', ru: 'между тем, а в это время' },

  { text: 'nevertheless', rel: 'despite', ru: 'тем не менее' },
  { text: 'nonetheless', rel: 'despite', ru: 'тем не менее' },
  { text: 'still', rel: 'despite', ru: 'и всё же' },
  { text: 'even so', rel: 'despite', ru: 'даже при этом' },
  { text: 'regardless', rel: 'despite', ru: 'несмотря на это' },
  { text: 'that said', rel: 'despite', ru: 'при этом, и всё же' },
  { text: 'that being said', rel: 'despite', ru: 'при всём этом' },

  { text: 'granted', rel: 'concede', ru: 'допустим, конечно' },
  { text: 'of course', rel: 'concede', ru: 'конечно (признаём очевидное)' },
  { text: 'admittedly', rel: 'concede', ru: 'надо признать' },
  { text: 'to be sure', rel: 'concede', ru: 'безусловно, конечно' },

  { text: 'for example', rel: 'example', ru: 'например' },
  { text: 'for instance', rel: 'example', ru: 'например' },
  { text: 'to illustrate', rel: 'example', ru: 'для иллюстрации' },

  { text: 'specifically', rel: 'specify', ru: 'а именно, конкретно' },
  { text: 'in particular', rel: 'specify', ru: 'в частности' },
  { text: 'to be exact', rel: 'specify', ru: 'точнее' },
  { text: 'namely', rel: 'specify', ru: 'а именно' },

  { text: 'that is', rel: 'restate', ru: 'то есть' },
  { text: 'in other words', rel: 'restate', ru: 'другими словами' },

  { text: 'in addition', rel: 'addition', ru: 'кроме того' },
  { text: 'additionally', rel: 'addition', ru: 'вдобавок' },
  { text: 'moreover', rel: 'addition', ru: 'более того' },
  { text: 'furthermore', rel: 'addition', ru: 'кроме того' },
  { text: 'what’s more', rel: 'addition', ru: 'более того' },
  { text: 'besides', rel: 'addition', ru: 'к тому же' },

  { text: 'similarly', rel: 'similar', ru: 'аналогично' },
  { text: 'likewise', rel: 'similar', ru: 'точно так же' },
  { text: 'in the same way', rel: 'similar', ru: 'таким же образом' },

  { text: 'indeed', rel: 'emphasis', ru: 'действительно, и в самом деле' },
  { text: 'in fact', rel: 'emphasis', ru: 'на самом деле, более того' },

  { text: 'instead', rel: 'instead', ru: 'вместо этого' },
  { text: 'rather', rel: 'instead', ru: 'скорее, напротив (после «не»)' },
  { text: 'on the contrary', rel: 'instead', ru: 'напротив (после «не»)' },
  { text: 'alternatively', rel: 'alternative', ru: 'или же, как вариант' },

  { text: 'first', rel: 'sequence', ru: 'сначала' },
  { text: 'next', rel: 'sequence', ru: 'затем' },
  { text: 'then', rel: 'sequence', ru: 'потом' },
  { text: 'afterward', rel: 'sequence', ru: 'после этого' },
  { text: 'subsequently', rel: 'sequence', ru: 'впоследствии' },
  { text: 'later', rel: 'sequence', ru: 'позже' },
  { text: 'previously', rel: 'sequence', ru: 'ранее' },
  { text: 'earlier', rel: 'sequence', ru: 'раньше' },
  { text: 'finally', rel: 'sequence', ru: 'наконец (последний шаг)' },

  { text: 'ultimately', rel: 'conclusion', ru: 'в конечном счёте' },
  { text: 'in the end', rel: 'conclusion', ru: 'в итоге' },
  { text: 'in conclusion', rel: 'conclusion', ru: 'в заключение' },
  { text: 'in sum', rel: 'conclusion', ru: 'подводя итог' },
  { text: 'in short', rel: 'conclusion', ru: 'короче говоря' },
  { text: 'overall', rel: 'conclusion', ru: 'в целом' },

  { text: 'to that end', rel: 'purpose', ru: 'с этой целью' },
  { text: 'to this end', rel: 'purpose', ru: 'с этой целью' },

  { text: 'fittingly', rel: 'fitting', ru: 'как и подобает, символично' },
]

/** «Therefore,» / « in other words, » → «therefore» / «in other words». */
export const normalizeWord = (text: string) =>
  text
    .toLowerCase()
    .replace(/'/g, '’')
    .replace(/[^a-z’ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const WORD_BY_TEXT = new Map(WORDS.map((w) => [w.text, w]))
export const findWord = (text: string): TransitionWord | undefined => WORD_BY_TEXT.get(normalizeWord(text))

/** Связь варианта: явная метка из упражнения или по словарю. */
export const relationOfOption = (o: { text: string; rel?: string }): string | undefined => o.rel || findWord(o.text)?.rel

/** Слово с заглавной буквы, как в вариантах SAT. */
export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * Варианты шага «что делает текст после пропуска?»: связи четырёх вариантов ответа (без повторов),
 * при нехватке — добавляются связи из других групп. null — если связь верного варианта неизвестна.
 */
export function relationStep(
  options: { text: string; rel?: string }[],
  answer: number,
  seed: number,
): { options: { id: string; label: string }[]; answer: number } | null {
  const correct = relationOfOption(options[answer])
  if (!correct || !relation(correct)) return null
  const ids: string[] = []
  for (const o of options) {
    const id = relationOfOption(o)
    if (id && relation(id) && !ids.includes(id)) ids.push(id)
  }
  const clusters = new Set(ids.map((id) => relation(id)!.cluster))
  const rand = rng(seed)
  for (const r of shuffled(RELATIONS, rand)) {
    if (ids.length >= 4) break
    if (clusters.has(r.cluster)) continue
    ids.push(r.id)
    clusters.add(r.cluster)
  }
  const order = shuffled(ids, rand)
  return {
    options: order.map((id) => ({ id, label: relation(id)!.label })),
    answer: order.indexOf(correct),
  }
}

/** Варианты-синонимы среди неверных: «Thus» и «Consequently» значат одно и то же — значит, оба неверны. */
export function synonymPairs(options: { text: string; rel?: string }[], answer: number): [string, string][] {
  const seen = new Map<string, string>()
  const pairs: [string, string][] = []
  options.forEach((o, i) => {
    if (i === answer) return
    const id = relationOfOption(o)
    if (!id) return
    const text = o.text.replace(/[,\s]+$/, '')
    const prev = seen.get(id)
    if (prev) pairs.push([prev, text])
    else seen.set(id, text)
  })
  return pairs
}

// --- Упражнения на слова -----------------------------------------------------------

/**
 * Упражнение на слово (разминка после карточки группы):
 * meaning — «Hence — это…?» (варианты — группы);
 * synonym — «Что значит то же, что Thus?» (варианты — слова);
 * pick — «Какое слово ставят, когда…» (варианты — слова).
 */
export interface WordDrill {
  id: string
  type: 'meaning' | 'synonym' | 'pick'
  /** Слово или связь, о которых спрашивают */
  word?: TransitionWord
  rel: string
  /** text — слово или название группы; hint — пояснение группы; word — слово из словаря (для перевода) */
  options: { text: string; hint?: string; word?: TransitionWord }[]
  answer: number
}

/** Слова, которые показывает упражнение группы: связи верных вариантов её упражнений. */
export function ruleRelations(items: { options: { text: string; rel?: string }[]; answer: number }[]): string[] {
  const ids = new Set<string>()
  for (const i of items) {
    const id = relationOfOption(i.options[i.answer] ?? { text: '' })
    if (id && relation(id)) ids.add(id)
  }
  return [...ids]
}

/** Собирает упражнение на слова группы; null — если в группе нет слов из словаря. */
export function buildWordDrill(rels: string[], seed: number, avoid: Set<string> = new Set()): WordDrill | null {
  const rand = rng(seed)
  const own = WORDS.filter((w) => rels.includes(w.rel))
  if (!own.length) return null
  const fresh = own.filter((w) => !avoid.has(w.text))
  const word = shuffled(fresh.length ? fresh : own, rand)[0]
  const rel = relation(word.rel)!
  // варианты из других групп — по одному на группу, как на экзамене
  const others = shuffled(
    RELATIONS.filter((r) => r.cluster !== rel.cluster),
    rand,
  ).filter((r, i, all) => all.findIndex((x) => x.cluster === r.cluster) === i)
  const synonyms = own.filter((w) => w.rel === word.rel && w.text !== word.text)
  const types: WordDrill['type'][] = synonyms.length ? ['meaning', 'synonym', 'pick'] : ['meaning', 'pick']
  const type = types[Math.floor(rand() * types.length)]
  const wordOf = (r: Relation) => shuffled(WORDS.filter((w) => w.rel === r.id), rand)[0]

  let options: WordDrill['options']
  if (type === 'meaning') {
    options = [rel, ...others.slice(0, 3)].map((r) => ({ text: r.name, hint: r.label }))
  } else {
    const right = type === 'synonym' ? shuffled(synonyms, rand)[0] : word
    const wrong = others.map(wordOf).filter((w): w is TransitionWord => Boolean(w)).slice(0, 3)
    options = [right, ...wrong].map((w) => ({ text: capitalized(w.text), word: w }))
  }
  const order = shuffled(
    options.map((_, i) => i),
    rand,
  )
  return {
    id: `w:${type}:${word.text}`.slice(0, 40),
    type,
    word,
    rel: rel.id,
    options: order.map((i) => options[i]),
    answer: order.indexOf(0),
  }
}
