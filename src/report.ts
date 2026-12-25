import { MIN_SAMPLE, STRONG_FROM, WEAK_BELOW, type Analytics } from './analytics'
import { addDays, daysUntil, formatDate, formatTimestamp, plural, pluralDays } from './dates'
import { KNOWN_STAGE, MAX_STAGE, trapLabel, type GrammarStats } from './grammar'
import { SKILLS, skillName } from './sat'
import {
  ACCURACY_STEPS,
  MIN_DAY_ANSWERS,
  VOLUME_STEPS,
  activitySince,
  stepOf,
  weeksBetween,
  type ActivityDay,
  type TrainerActivityData,
  type TrainerFilter,
} from './trainerActivity'
import type { Assignment, Lesson, ScoreEntry, Student } from './types'
import type { VocabStats } from './vocab'

// Отчёт по ученику — один самостоятельный HTML-файл (без скриптов и внешних ссылок): открывается на любом
// устройстве, его можно отправить или распечатать. Поэтому в отчёт НЕ попадают оплата, заметки репетитора и
// контакты — новые поля добавлять осознанно.
//
// Отчёт состоит из блоков. Главный сейчас — «Тренажёры»: два числа над своими календарями, слова и грамматика, картина
// за 3 секунды. Остальные блоки (навыки, задания, уроки, тесты) пока короткие списки ниже; со временем их станет больше.
// Не больше двух страниц А4: пределы MAX_* подобраны так, чтобы всё вместе не заняло третью страницу.
// Пояснений мелким шрифтом нет: что требует пояснения, в отчёт не идёт.

export interface ReportInput {
  student: Student
  /** Первый и последний день периода, YYYY-MM-DD */
  from: string
  to: string
  /** null — локальный режим или данные не загрузились */
  activity: TrainerActivityData | null
  vocab: VocabStats | null
  grammar: GrammarStats | null
  /** Задания, сданные за период, и их разбор по навыкам */
  submitted: Assignment[]
  analytics: Analytics | null
  /** Заданий ждёт сдачи на сегодня */
  pending: number
  titleOf: (setId: string) => string
  lessons: Lesson[]
  scores: ScoreEntry[]
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
/** Сколько последних недель показывать в календаре. */
const MAX_WEEKS = 20
/** Сколько последних строк показывать в списках заданий, уроков и тестов. */
const MAX_ROWS = 6
/** Сколько правил показывать (слабые — первыми). */
const MAX_RULES = 14

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const share = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0)
const inPeriod = (day: string, r: { from: string; to: string }) => day >= r.from && day <= r.to
const shortDate = (iso: string) => formatDate(iso).replace(/ \d{4}$/, '')
/** Число дней от from до to включительно. */
const spanOf = (from: string, to: string) => daysUntil(to) - daysUntil(from) + 1

/** «5–25 дек.», «28 нояб. – 25 дек.» */
const periodText = (from: string, to: string) =>
  from.slice(0, 7) === to.slice(0, 7)
    ? `${Number(from.slice(8))}–${formatDate(to)}`
    : `${formatDate(from)} – ${formatDate(to)}`

// --- Блок «Тренажёры»: два календаря --------------------------------------------------------

/** Календарь-хитмап: строка — неделя, столбец — день недели, значение написано в ячейке (поэтому без легенды). */
function calendar(
  caption: string,
  from: string,
  to: string,
  byDay: Map<string, ActivityDay>,
  cell: (d: ActivityDay) => { text: string; tone: string },
): string {
  const weeks = weeksBetween(from, to).slice(-MAX_WEEKS)
  const rows = weeks.map((week) => {
    const cells = WEEKDAYS.map((_, i) => {
      const day = addDays(week, i)
      if (day < from || day > to) return '<td></td>'
      const d = byDay.get(day)
      if (!d) return `<td class="none" title="${formatDate(day)}: без занятий"></td>`
      const { text, tone } = cell(d)
      return `<td class="${tone}" title="${formatDate(day)}: верно ${d.correct} из ${d.reviews}">${text}</td>`
    })
    return `<tr><th>${shortDate(week)}</th>${cells.join('')}</tr>`
  })
  return `<table class="cal${weeks.length > 10 ? ' dense' : ''}"><caption>${caption}</caption><thead><tr><td></td>${WEEKDAYS.map((w) => `<th>${w}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

const daysOf = (r: ReportInput, filter: TrainerFilter) =>
  (r.activity?.days ?? []).filter((d) => d.trainer === filter && inPeriod(d.day, r))

/** Процент верных за период; null — ответов не было. */
function accuracyOf(days: ActivityDay[]): number | null {
  const total = days.reduce((n, d) => n + d.reviews, 0)
  return total ? share(days.reduce((n, d) => n + d.correct, 0), total) : null
}

function activityBlock(r: ReportInput): string {
  const since = r.activity && activitySince(r.activity, 'all')
  if (!since || since > r.to) return ''
  // дни до включения тренеров пропусками не считаются
  const from = since > r.from ? since : r.from
  const days = daysOf(r, 'all')
  const span = spanOf(from, r.to)
  const accuracy = accuracyOf(days)
  const byDay = new Map(days.map((d) => [d.day, d]))
  // цвет — по округлённому проценту, чтобы ячейка «85» попадала в ступень «от 85%»
  const steps = ACCURACY_STEPS.map((s) => Math.round(s * 100))
  return `<div class="cols">
<div><p class="hero"><b>${days.length} из ${span}</b> ${plural(span, 'дня', 'дней', 'дней')} с занятиями</p>${calendar(
    'Ответов в день',
    from,
    r.to,
    byDay,
    (d) => ({ text: String(d.reviews), tone: `v${stepOf(d.reviews, VOLUME_STEPS)}` }),
  )}</div>
<div><p class="hero"><b>${accuracy === null ? '—' : `${accuracy}%`}</b> верных ответов</p>${calendar(
    'Верных в день, %',
    from,
    r.to,
    byDay,
    (d) => {
      const pct = share(d.correct, d.reviews)
      return {
        text: d.reviews ? String(pct) : '—',
        tone: d.reviews < MIN_DAY_ANSWERS ? 'few' : `a${stepOf(pct, steps)}`,
      }
    },
  )}</div>
</div>`
}

// --- Блок «Тренажёры»: слова и грамматика ------------------------------------------------------

interface Progress {
  title: string
  started: number
  known: number
  due: number
  total: number
  /** «слов», «правил» — что считаем */
  unit: string
  accuracy: number | null
  hint: string
}

function progressBlock(p: Progress): string {
  const rows: [string, string][] = [
    ['Выучено', String(p.known)],
    ['Пора повторить', String(p.due)],
    ...(p.accuracy === null ? [] : ([['Верно', `${p.accuracy}%`]] as [string, string][])),
  ]
  return `<div><h3>${p.title}</h3>
<p class="hero"><b>${share(p.started, p.total)}%</b> ${p.unit}: ${p.started} из ${p.total}</p>
<p class="meter"><i class="known" style="width:${(p.known / p.total) * 100}%"></i><i style="width:${((p.started - p.known) / p.total) * 100}%"></i></p>
<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${p.hint && `<p class="hint">${p.hint}</p>`}</div>`
}

function progressBlocks(r: ReportInput): string {
  const blocks: string[] = []
  const v = r.vocab
  if (v?.started) {
    const hard = v.hard.slice(0, 5).map((h) => esc(h.word))
    blocks.push(
      progressBlock({
        title: 'Слова',
        started: v.started,
        known: v.known,
        due: v.due,
        total: v.words_total,
        unit: 'банка слов',
        accuracy: accuracyOf(daysOf(r, 'vocab')),
        hint: hard.length ? `<b>Трудные:</b> ${hard.join(', ')}` : '',
      }),
    )
  }
  const g = r.grammar
  if (g?.started) {
    const trap = g.traps[0]
    blocks.push(
      progressBlock({
        title: 'Грамматика',
        started: g.started,
        known: g.known,
        due: g.due,
        total: g.rules_total,
        unit: 'правил',
        accuracy: accuracyOf(daysOf(r, 'grammar')),
        hint: trap && trap.n > 1 ? `<b>Частая ошибка:</b> ${esc(trapLabel(trap.trap))}` : '',
      }),
    )
  }
  return blocks.length ? `<div class="cols split">${blocks.join('')}</div>` : ''
}

// --- Остальные блоки ---------------------------------------------------------------------------

const block = (title: string, body: string) => `<div><h2>${title}</h2>${body}</div>`

const moreHint = (n: number) => (n > 0 ? `<p class="hint">и ещё ${n}</p>` : '')

/** Список «дата — название — результат»: последние MAX_ROWS строк, свежие сверху. */
function list(rows: { date: string; text: string; value?: string }[]): string {
  const shown = rows.slice(-MAX_ROWS).reverse()
  return `<ul class="list">${shown
    .map((x) => `<li><span>${x.date}</span><span>${x.text}</span>${x.value ? `<b>${x.value}</b>` : ''}</li>`)
    .join('')}</ul>${moreHint(rows.length - shown.length)}`
}

function skillsBlock(r: ReportInput): string {
  const skills = SKILLS.flatMap((s) => {
    const st = r.analytics?.skills.get(s.id)
    return st?.total ? [st] : []
  }).sort((a, b) => a.correct / a.total - b.correct / b.total)
  if (!skills.length) return ''
  const rows = skills.map((s) => {
    const acc = s.correct / s.total
    const tone = s.total < MIN_SAMPLE ? 'thin' : acc < WEAK_BELOW ? 'weak' : acc >= STRONG_FROM ? 'known' : ''
    return `<li><span>${esc(skillName(s.skillId))}</span><span class="meter"><i class="${tone}" style="width:${share(s.correct, s.total)}%"></i></span><b>${share(s.correct, s.total)}%</b></li>`
  })
  return block('Навыки', `<ul class="bars">${rows.join('')}</ul>`)
}

function assignmentsBlock(r: ReportInput): string {
  if (!r.submitted.length && !r.pending) return ''
  const rows = r.submitted.map((a) => ({
    date: formatTimestamp(a.submittedAt ?? ''),
    text: esc(r.titleOf(a.setId)),
    value: `${share(a.correctCount ?? 0, a.totalCount ?? 0)}%`,
  }))
  const pending = r.pending ? `<p class="hint">Не сдано: ${r.pending}</p>` : ''
  return block('Задания', (rows.length ? list(rows) : '') + pending)
}

function lessonsBlock(r: ReportInput): string {
  const lessons = r.lessons.filter((l) => inPeriod(l.date, r)).sort((a, b) => a.date.localeCompare(b.date))
  if (!lessons.length) return ''
  return block(
    'Уроки',
    list(
      lessons.map((l) => ({
        date: formatDate(l.date),
        text: esc(l.title || l.plan?.title || l.topics.map(skillName).join(', ') || 'Урок'),
      })),
    ),
  )
}

function scoresBlock(r: ReportInput): string {
  const scores = r.scores.filter((s) => inPeriod(s.date, r)).sort((a, b) => a.date.localeCompare(b.date))
  if (!scores.length) return ''
  return block(
    'Пробные тесты',
    list(scores.map((s) => ({ date: formatDate(s.date), text: esc(s.source || 'Тест'), value: String(s.score) }))),
  )
}

/** Начатые правила, слабые сверху. */
function rulesBlock(g: GrammarStats | null): string {
  const started = (g?.rules ?? [])
    .filter((x) => x.stage !== null)
    .sort((a, b) => a.stage! - b.stage! || (b.lapses ?? 0) - (a.lapses ?? 0))
  if (!started.length) return ''
  const rows = started.slice(0, MAX_RULES).map((x) => {
    const dots = Array.from({ length: MAX_STAGE }, (_, i) => `<i${i < x.stage! ? ' class="on"' : ''}></i>`).join('')
    return `<li><span>${esc(x.title)}</span><span class="dots${x.stage! >= KNOWN_STAGE ? ' done' : ''}" title="Ступень ${x.stage} из ${MAX_STAGE}">${dots}</span></li>`
  })
  return `<div class="part"><h3>Правила грамматики</h3><ul class="rules">${rows.join('')}</ul>${moreHint(started.length - rows.length)}</div>`
}

function trainersBlock(r: ReportInput): string {
  const body = activityBlock(r) + progressBlocks(r) + rulesBlock(r.grammar)
  return body && `<h2>Тренажёры</h2>${body}`
}

const CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f1f1f6;color:#111318;font:15px/1.45 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{max-width:860px;margin:0 auto;padding:24px 16px}
.page{padding:32px 36px;border-radius:14px;background:#fff}
h1,h2,h3,p,ul,dl,dd{margin:0;padding:0}
ul{list-style:none}
header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:8px 24px;margin-bottom:28px}
h1{font-size:28px;line-height:1.2;overflow-wrap:anywhere}
header p{color:#5d6072}
header .exam{text-align:right}
header .exam b{display:block;color:#111318;font-size:20px;line-height:1.2}
h2{margin-bottom:10px;font-size:20px;line-height:1.25}
h3{margin-bottom:6px;font-size:16px}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:28px 36px}
.cols>div{min-width:0}
.split,.part{margin-top:24px}
.more{margin-top:28px;padding-top:24px;border-top:1px solid #e4e4ee}
.hero{color:#3c3f4a}
.hero b{margin-right:4px;color:#111318;font-size:28px;line-height:1.2;font-variant-numeric:tabular-nums}
.cal{width:calc(100% + 6px);margin:10px -3px 0;table-layout:fixed;border-collapse:separate;border-spacing:3px;font-variant-numeric:tabular-nums}
.cal caption{padding:0 3px 4px;color:#5d6072;font-size:13px;text-align:left}
.cal th{padding:0;color:#5d6072;font-size:12px;font-weight:500}
.cal thead td{width:54px}
.cal tbody th{text-align:left;white-space:nowrap}
.cal tbody td{height:32px;padding:0;border-radius:6px;text-align:center;font-size:13px;font-weight:600}
.dense tbody td{height:23px;font-size:12px}
.none{background:#f1f1f5}
.few{color:#5d6072;box-shadow:inset 0 0 0 1px #d2d2e0}
.v1{background:#e8e8f9}.v2{background:#c7c7f1}.v3{background:#9d9de6}.v4{background:#5b5bd6;color:#fff}
.a1{background:#d98a00}.a2{background:#f4d9a6}.a3{background:#b1dad4}.a4{background:#0b7f6e;color:#fff}
.meter{display:flex;height:8px;border-radius:4px;overflow:hidden;background:#ebebf1}
.meter i{background:#9d9de6}
.meter .known{background:#0b7f6e}.meter .weak{background:#d98a00}.meter .thin{background:#c4c4d2}
.hero+.meter{margin:8px 0 12px}
dl div{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #eeeef4}
dt{color:#3c3f4a}
dd{font-weight:600;font-variant-numeric:tabular-nums}
.hint{margin-top:10px;color:#3c3f4a;font-size:14px}
.list li{display:grid;grid-template-columns:64px minmax(0,1fr) auto;gap:10px;padding:5px 0;border-bottom:1px solid #eeeef4}
.list span:first-child{color:#5d6072}
.list span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bars li{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) 40px;gap:10px;align-items:center;padding:4px 0}
.bars b{text-align:right;font-variant-numeric:tabular-nums}
.rules{columns:2;column-gap:36px}
.rules li{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:5px 0;border-bottom:1px solid #eeeef4;break-inside:avoid}
.dots{display:inline-flex;flex:none;gap:3px}
.dots i{width:8px;height:8px;border-radius:50%;background:#e0e0ea}
.dots .on{background:#9d9de6}
.done .on{background:#0b7f6e}
@media(max-width:640px){
main{padding:0}.page{padding:24px 16px;border-radius:0}
.cols{grid-template-columns:1fr}.rules{columns:1}header .exam{text-align:left}.cal thead td{width:50px}
}
@page{size:A4;margin:12mm}
@media print{
body{background:#fff;font-size:13px}main{max-width:none;padding:0}
.page{padding:0;border-radius:0}.cols>div,.part{break-inside:avoid}h2,h3{break-after:avoid}
.cols{grid-template-columns:1fr 1fr}.rules{columns:2}
}
`

/** Собирает файл отчёта. */
export function buildReportHtml(r: ReportInput): string {
  const s = r.student
  const last = [...r.scores].sort((a, b) => a.date.localeCompare(b.date)).at(-1)
  const left = s.examDate ? daysUntil(s.examDate) : -1
  const scores = [
    s.baselineScore && `старт ${s.baselineScore}`,
    last && `сейчас ${last.score}`,
    s.targetScore && `цель ${s.targetScore}`,
  ].filter(Boolean)
  const exam =
    left >= 0
      ? `<p class="exam"><b>${left ? `${left} ${pluralDays(left)}` : 'сегодня'}</b>${left ? 'до экзамена' : 'экзамен'}</p>`
      : ''
  const trainers = trainersBlock(r)
  const others = [skillsBlock(r), assignmentsBlock(r), lessonsBlock(r), scoresBlock(r)].join('')
  const more = others && `<div class="cols${trainers ? ' more' : ''}">${others}</div>`
  const header = `<header><div><h1>${esc(s.name)}</h1><p>${[periodText(r.from, r.to), ...scores].join(' · ')}</p></div>${exam}</header>`
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Отчёт: ${esc(s.name)}</title><style>${CSS}</style></head>
<body><main>
<section class="page">${header}${trainers + more || '<p>За этот период занятий не было.</p>'}</section>
</main></body></html>`
}
