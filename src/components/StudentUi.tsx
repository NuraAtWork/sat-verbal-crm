import { CircleCheck, Flame, ListChecks, RotateCcw, Sparkles, Target, Timer, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { PortalBack } from '../portal/PortalBack'
import { resultTitle, resultTone } from '../results'
import { formatDuration } from '../sets'
import type { QuestionResult } from '../types'

// Общие части страниц ученика — тренеров и страницы задания (docs/DESIGN.md, разделы 12–13).
// Тон (класс .tone-*) ставится на карточку: от него красится иконка в шапке и полоска прогресса.

/** Плитка с иконкой в своём тоне. */
export function IconTile({ icon: Icon, tone, value, label }: { icon: LucideIcon; tone: string; value: ReactNode; label: string }) {
  return (
    <div className={`vt-tile ${tone}`}>
      <span className="vt-tile-icon" aria-hidden="true">
        <Icon size={17} />
      </span>
      <span className="vt-tile-value">{value}</span>
      <span className="vt-tile-label">{label}</span>
    </div>
  )
}

/** Шапка экрана: иконка в тоне карточки, строка над заголовком, заголовок и необязательная метка. */
export function Hero({ icon: Icon, kicker, title, tag }: { icon: LucideIcon; kicker: string; title: string; tag?: string }) {
  return (
    <div className="vt-hero">
      <span className="vt-hero-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <div className="vt-hero-text">
        <p className="vt-hero-hi">{kicker}</p>
        <h1>
          {title}
          {tag && <span className="vt-demo">{tag}</span>}
        </h1>
      </div>
    </div>
  )
}

// --- Разбор задания --------------------------------------------------------------------

/** Легенда палитры разбора: три состояния. */
export function ReviewLegend() {
  return (
    <div className="rv-legend">
      <span>
        <i className="rv-ok" /> верно
      </span>
      <span>
        <i className="rv-bad" /> неверно
      </span>
      <span>
        <i className="rv-skip" /> без ответа
      </span>
    </div>
  )
}

/** Статус вопроса в разборе — плашкой, и время на вопрос. */
export function ReviewStatus({ r, where }: { r: QuestionResult; where: string }) {
  const [cls, text] = r.is_correct
    ? ['is-ok', 'Верно']
    : r.answer
      ? ['is-bad', `Неверно · твой ответ ${r.answer}, верно ${r.correct}`]
      : ['is-skip', `Без ответа · верно ${r.correct}`]
  return (
    <div className="rv-status">
      <span className="vt-label">{where}</span>
      <span className={`rv-chip ${cls}`}>{text}</span>
      <span className="rv-time">
        <Timer size={14} aria-hidden="true" /> {formatDuration(r.time_sec)}
      </span>
    </div>
  )
}

// --- Тренеры словаря и грамматики ----------------------------------------------------

/** Иконки и тона плиток тренеров: одинаковые в обоих. */
const TILE = {
  due: { icon: RotateCcw, tone: 'tone-sky' },
  fresh: { icon: Sparkles, tone: 'tone-violet' },
  streak: { icon: Flame, tone: 'tone-amber' },
  known: { icon: CircleCheck, tone: 'tone-green' },
  count: { icon: ListChecks, tone: 'tone-sky' },
} as const satisfies Record<string, { icon: LucideIcon; tone: string }>

export function Tile({ kind, value, label }: { kind: keyof typeof TILE; value: number | string; label: string }) {
  const { icon, tone } = TILE[kind]
  return <IconTile icon={icon} tone={tone} value={value} label={label} />
}

/** Шапка стартового экрана тренера. */
export function TrainerHead({ icon, greeting, title, demo }: { icon: LucideIcon; greeting: string; title: string; demo: boolean }) {
  return <Hero icon={icon} kicker={greeting} title={title} tag={demo ? 'демо' : undefined} />
}

/** Итог сессии тренера: заголовок по результату, плитки, что повторить — тёплыми чипами. */
export function SessionDone(props: {
  tone: string
  count: ReactNode
  fresh: ReactNode
  pct: number | null
  mistakes: string[]
  onDone: () => void
}) {
  const { tone, count, fresh, pct, mistakes, onDone } = props
  return (
    <div className={`solve-card vt-card ${tone}`}>
      <PortalBack />
      <Hero icon={CircleCheck} kicker="Сессия завершена" title={resultTitle(pct, 'Тренировка сделана')} />
      <div className="vt-tiles">
        {count}
        {fresh}
        <IconTile icon={Target} tone={resultTone(pct) || 'tone-indigo'} value={pct === null ? '—' : `${pct}%`} label="с первой попытки" />
      </div>
      {mistakes.length > 0 && (
        <div className="vt-again">
          <p className="vt-label">Стоит повторить</p>
          <div className="vt-again-list">
            {mistakes.map((m) => (
              <span key={m} className="vt-again-chip">
                {m}
              </span>
            ))}
          </div>
        </div>
      )}
      <button className="sbtn sbtn-primary sbtn-big" onClick={onDone}>
        Готово
      </button>
    </div>
  )
}
