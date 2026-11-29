import { CircleCheck, Flame, ListChecks, RotateCcw, Sparkles, Target, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { PortalBack } from '../portal/PortalBack'

// Общие части экранов тренеров словаря и грамматики (docs/DESIGN.md, раздел 12).
// У тренера свой тон (класс .tone-* на карточке и на сессии): словарь — фиолетовый, грамматика — бирюзовый.

/** Иконки и тона плиток: одинаковые в обоих тренерах. */
const TILE = {
  due: { icon: RotateCcw, tone: 'tone-sky' },
  fresh: { icon: Sparkles, tone: 'tone-violet' },
  streak: { icon: Flame, tone: 'tone-amber' },
  known: { icon: CircleCheck, tone: 'tone-green' },
  count: { icon: ListChecks, tone: 'tone-sky' },
} as const satisfies Record<string, { icon: LucideIcon; tone: string }>

export function Tile({ kind, value, label, tone }: { kind: keyof typeof TILE; value: number | string; label: string; tone?: string }) {
  const { icon: Icon, tone: own } = TILE[kind]
  return (
    <div className={`vt-tile ${tone ?? own}`}>
      <span className="vt-tile-icon" aria-hidden="true">
        <Icon size={17} />
      </span>
      <span className="vt-tile-value">{value}</span>
      <span className="vt-tile-label">{label}</span>
    </div>
  )
}

/** Шапка стартового экрана: иконка тренера в его тоне, приветствие и название. */
export function TrainerHead({ icon: Icon, greeting, title, demo }: { icon: LucideIcon; greeting: string; title: string; demo: boolean }) {
  return (
    <div className="vt-hero">
      <span className="vt-hero-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <div className="vt-hero-text">
        <p className="vt-hero-hi">{greeting}</p>
        <h1>
          {title}
          {demo && <span className="vt-demo">демо</span>}
        </h1>
      </div>
    </div>
  )
}

/** Пороги как в Аналитике кабинета: ≥ 85% — хорошо, < 70% — подтянуть. */
function resultTone(pct: number | null): string {
  if (pct === null) return ''
  return pct >= 85 ? 'tone-green' : pct < 70 ? 'tone-amber' : ''
}

function doneTitle(pct: number | null): string {
  if (pct === null || pct >= 85) return 'Отлично!'
  return pct >= 70 ? 'Хорошая работа' : 'Тренировка сделана'
}

/** Итог сессии: заголовок по результату, плитки, что повторить — тёплыми чипами. */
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
      <div className="vt-hero">
        <span className="vt-hero-icon" aria-hidden="true">
          <CircleCheck size={22} />
        </span>
        <div className="vt-hero-text">
          <p className="vt-hero-hi">Сессия завершена</p>
          <h1>{doneTitle(pct)}</h1>
        </div>
      </div>
      <div className="vt-tiles">
        {count}
        {fresh}
        <div className={`vt-tile ${resultTone(pct) || 'tone-indigo'}`}>
          <span className="vt-tile-icon" aria-hidden="true">
            <Target size={17} />
          </span>
          <span className="vt-tile-value">{pct === null ? '—' : `${pct}%`}</span>
          <span className="vt-tile-label">с первой попытки</span>
        </div>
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
