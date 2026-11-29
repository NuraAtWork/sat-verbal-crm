import { Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDate, today } from '../dates'
import { newId } from '../db'
import { STATUS_LABELS } from '../sat'
import type { Lesson, Student } from '../types'
import { QuickStartContext, avatarTone, initials, type PickOptions } from '../quickStart'
import { useStore } from '../useStore'

const STATUS_ORDER: Record<Student['status'], number> = { active: 0, lead: 1, paused: 2, finished: 3 }

/**
 * Быстрый старт урока «на бегу»: выбрать ученика → в журнале появляется урок на сегодня →
 * открывается его документ. Если сегодня урок с этим учеником уже есть — открывается он.
 */
export function QuickStartProvider({ children }: { children: ReactNode }) {
  const { db, dispatch } = useStore()
  const navigate = useNavigate()
  const [open, setOpen] = useState<PickOptions | null>(null)

  const startLesson = useCallback(
    (studentId: string) => {
      const t = today()
      const mine = db.lessons.filter((l) => l.studentId === studentId)
      const existing = mine.find((l) => l.date === t)
      if (existing) {
        navigate(`/lessons/${existing.id}`)
        return
      }
      // Длительность — как у прошлого урока этого ученика.
      const last = [...mine].sort((a, b) => b.date.localeCompare(a.date))[0]
      const lesson: Lesson = {
        id: newId(),
        studentId,
        date: t,
        durationMin: last?.durationMin || 60,
        topics: [],
        homework: '',
        notes: '',
        paid: false,
        title: '',
        body: '',
      }
      dispatch({ type: 'lesson/upsert', lesson })
      navigate(`/lessons/${lesson.id}`)
    },
    [db.lessons, dispatch, navigate],
  )

  const value = useMemo(
    () => ({ openQuickStart: (opts?: PickOptions) => setOpen(opts ?? {}), startLesson }),
    [startLesson],
  )

  return (
    <QuickStartContext.Provider value={value}>
      {children}
      {open && (
        <QuickStartDialog
          title={open.title ?? 'Начать урок'}
          hint={open.hint ?? 'Урок на сегодня появится в журнале ученика, и откроется документ урока.'}
          onClose={() => setOpen(null)}
          onPick={(id) => {
            setOpen(null)
            ;(open.onPick ?? startLesson)(id)
          }}
        />
      )}
    </QuickStartContext.Provider>
  )
}

interface DialogProps {
  title: string
  hint: string
  onClose: () => void
  onPick: (studentId: string) => void
}

function QuickStartDialog({ title, hint, onClose, onPick }: DialogProps) {
  const { db } = useStore()
  const ref = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const t = today()

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  const lastLesson = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of db.lessons) if ((m.get(l.studentId) ?? '') < l.date) m.set(l.studentId, l.date)
    return m
  }, [db.lessons])

  // Сначала активные, внутри — с кем занимались недавно.
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return db.students
      .filter((s) => s.status !== 'finished' || q)
      .filter((s) => !q || s.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
          (lastLesson.get(b.id) ?? '').localeCompare(lastLesson.get(a.id) ?? '') ||
          a.name.localeCompare(b.name, 'ru'),
      )
  }, [db.students, query, lastLesson])

  const pick = list[Math.min(active, list.length - 1)]

  return (
    <dialog
      ref={ref}
      className="qs-dialog"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-labelledby="qs-title"
    >
      <div className="qs-box">
        <h2 id="qs-title">{title}</h2>
        <p className="muted small">{hint}</p>
        <label className="qs-search">
          <Search size={15} aria-hidden="true" />
          <input
            autoFocus
            placeholder="Имя ученика"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((i) => Math.min(i + 1, list.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter' && pick) {
                e.preventDefault()
                onPick(pick.id)
              }
            }}
            aria-label="Найти ученика"
          />
        </label>
        {list.length === 0 ? (
          <p className="muted qs-empty">{db.students.length ? 'Никого не нашлось.' : 'Сначала добавьте ученика.'}</p>
        ) : (
          <ul className="qs-list" role="listbox" aria-label="Ученики">
            {list.map((s, i) => {
              const last = lastLesson.get(s.id)
              return (
                <li key={s.id} role="option" aria-selected={s === pick}>
                  <button
                    className={s === pick ? 'qs-item is-active' : 'qs-item'}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => onPick(s.id)}
                  >
                    <span className={`qs-avatar ${avatarTone(s.id)}`} aria-hidden="true">
                      {initials(s.name)}
                    </span>
                    <span className="qs-name">{s.name}</span>
                    <span className="muted small">
                      {last === t
                        ? 'урок сегодня — открыть'
                        : last
                          ? `прошлый урок ${formatDate(last)}`
                          : s.status === 'active'
                            ? 'ещё не было уроков'
                            : STATUS_LABELS[s.status].toLowerCase()}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <div className="qs-foot muted small">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> выбрать · <kbd>Enter</kbd> начать
          </span>
          <button className="btn btn-small" onClick={() => ref.current?.close()}>
            Отмена
          </button>
        </div>
      </div>
    </dialog>
  )
}
