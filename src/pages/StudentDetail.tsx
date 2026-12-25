import { ChartNoAxesColumn, ClipboardList, FileText, KeyRound, LayoutDashboard, NotebookPen, Pencil, Play, Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, useParams } from 'react-router-dom'
import { StudentAssignments } from '../components/Assignments'
import { useQuickStart } from '../quickStart'
import { NextSets, SkillAnalyticsCard } from '../components/SkillAnalytics'
import { ScoreChart } from '../components/ScoreChart'
import { Avatar } from '../components/Avatar'
import { SkillChip } from '../components/SkillChip'
import { StatusBadge } from '../components/StatusBadge'
import { StudentPortal } from '../components/StudentPortal'
import { StudentGrammar } from '../components/StudentGrammar'
import { StudentTelegram } from '../components/StudentTelegram'
import { StudentVocab } from '../components/StudentVocab'
import { describeExam, formatDate, today } from '../dates'
import { DOMAINS, DOMAIN_TONE, SKILLS, parseScore } from '../sat'
import { lessonsOf, newId, scoresOf } from '../db'
import { useSkillAnalytics } from '../useSkillAnalytics'
import { useStore } from '../useStore'
import type { Lesson, Student } from '../types'

/** Вкладки карточки ученика; id — сегмент адреса `#/students/<id>/<вкладка>` (у «Обзора» сегмента нет). */
const TABS = [
  { id: '', label: 'Обзор', icon: LayoutDashboard },
  { id: 'lessons', label: 'Уроки', icon: NotebookPen },
  { id: 'tasks', label: 'Задания и навыки', icon: ClipboardList },
  { id: 'student', label: 'Кабинет и тренеры', icon: KeyRound },
] as const

/** Старые адреса вкладок (было семь) → куда их содержимое переехало. */
const MOVED: Record<string, string> = { skills: 'tasks', scores: '', trainers: 'student', access: 'student' }

export function StudentDetail() {
  const { id, tab: tabParam = '' } = useParams()
  const { db } = useStore()
  const student = db.students.find((s) => s.id === id)
  // Аналитика по навыкам (облако): reloadKey перечитывает и её, и список заданий.
  const [reloadKey, setReloadKey] = useState(0)
  const skillData = useSkillAnalytics(student?.id, reloadKey)
  const reload = () => setReloadKey((k) => k + 1)

  if (!student) {
    return (
      <div className="page">
        <p>Ученик не найден.</p>
        <Link to="/students">← К списку</Link>
      </div>
    )
  }
  const tab = TABS.find((t) => t.id === tabParam)
  const base = `/students/${student.id}`
  if (!tab) {
    const moved = MOVED[tabParam]
    return <Navigate to={moved ? `${base}/${moved}` : base} replace />
  }

  const scores = scoresOf(db, student.id)
  const lessons = lessonsOf(db, student.id)
  const latest = scores.length ? scores[scores.length - 1].score : null

  return (
    <div className="page">
      <Link className="back" to="/students">
        ← Ученики
      </Link>
      <div className="page-head">
        <h1>
          <Avatar id={student.id} name={student.name} size="lg" />
          {student.name} <StatusBadge status={student.status} />
        </h1>
        <div className="row">
          <Link className="btn" to={`${base}/report`}>
            <ChartNoAxesColumn size={15} aria-hidden="true" /> Отчёт
          </Link>
          <Link className="btn" to={`${base}/edit`}>
            <Pencil size={15} aria-hidden="true" /> Редактировать
          </Link>
        </div>
      </div>

      <nav className="tabs" aria-label="Разделы карточки ученика">
        {TABS.map((t) => (
          <NavLink
            key={t.id}
            to={t.id ? `${base}/${t.id}` : base}
            end
            replace
            className={({ isActive }) => (isActive ? 'tab is-active' : 'tab')}
          >
            <t.icon size={15} aria-hidden="true" />
            <span>{t.label}</span>
            {t.id === 'lessons' && lessons.length > 0 && <span className="tab-count">{lessons.length}</span>}
          </NavLink>
        ))}
      </nav>

      {tab.id === '' && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{student.baselineScore ?? '—'}</span>
              <span className="stat-label">Стартовый балл</span>
            </div>
            <div className="stat">
              <span className="stat-value">{latest ?? '—'}</span>
              <span className="stat-label">Последний тест</span>
            </div>
            <div className="stat">
              <span className="stat-value">{student.targetScore ?? '—'}</span>
              <span className="stat-label">Цель</span>
            </div>
            <div className="stat">
              <span className="stat-value small-value">{student.examDate ? formatDate(student.examDate) : '—'}</span>
              <span className="stat-label">Экзамен {student.examDate && `· ${describeExam(student.examDate)}`}</span>
            </div>
          </div>

          <div className="grid-2">
            <section className="card">
              <h2>Профиль</h2>
              <dl className="dl">
                <dt>Контакт</dt>
                <dd>{student.contact || '—'}</dd>
                <dt>Родитель</dt>
                <dd>{student.parentContact || '—'}</dd>
                <dt>Занимается с</dt>
                <dd>{formatDate(student.startDate)}</dd>
                <dt>Уроков</dt>
                <dd>
                  {lessons.length}
                  {lessons.some((l) => !l.paid) && (
                    <span className="muted"> · не оплачено: {lessons.filter((l) => !l.paid).length}</span>
                  )}
                </dd>
              </dl>
              {student.notes && <p className="notes">{student.notes}</p>}
            </section>

            <LastLesson lessons={lessons} studentId={student.id} />
          </div>

          <section className="card">
            <h2>Прогресс R&W</h2>
            <ScoreChart scores={scores} baseline={student.baselineScore} target={student.targetScore} />
            <ScoreList studentId={student.id} />
            <AddScoreForm student={student} />
          </section>
        </>
      )}

      {tab.id === 'lessons' && (
        <section className="card">
          <h2>Уроки</h2>
          <AddLessonForm student={student} />
          <LessonList lessons={lessons} />
        </section>
      )}

      {tab.id === 'tasks' && (
        <>
          {skillData.enabled && <NextSets data={skillData} studentId={student.id} onAssigned={reload} />}
          <section className="card">
            <h2>Задания</h2>
            <StudentAssignments key={reloadKey} student={student} />
          </section>
          {/* В облаке «проходили на уроках» и «как решает» — одна таблица навыков вместо «Пройденных тем». */}
          {skillData.enabled ? (
            <SkillAnalyticsCard data={skillData} lessons={lessons} onReload={reload} />
          ) : (
            <section className="card">
              <h2>Пройденные темы</h2>
              <SkillCoverage lessons={lessons} />
            </section>
          )}
        </>
      )}

      {tab.id === 'student' && (
        <>
          <section className="card">
            <h2>Кабинет ученика</h2>
            <StudentPortal key={student.id} student={student} />
          </section>
          <div className="grid-2">
            <section className="card">
              <h2>Словарь</h2>
              <StudentVocab key={student.id} student={student} />
            </section>
            <section className="card">
              <h2>Грамматика</h2>
              <StudentGrammar key={student.id} student={student} />
            </section>
          </div>
          <section className="card">
            <h2>Telegram</h2>
            <StudentTelegram key={student.id} student={student} />
          </section>
        </>
      )}
    </div>
  )
}

/** Последний урок на «Обзоре»: дата, тема, ДЗ, документ и быстрый старт. */
function LastLesson({ lessons, studentId }: { lessons: Lesson[]; studentId: string }) {
  const { startLesson } = useQuickStart()
  const last = lessons[0]
  return (
    <section className="card">
      <div className="row spread">
        <h2>Последний урок</h2>
        {last && (
          <Link className="muted small" to={`/students/${studentId}/lessons`}>
            Все уроки →
          </Link>
        )}
      </div>
      {last ? (
        <div className="last-lesson">
          <div>
            <strong>{formatDate(last.date)}</strong>
            {(last.title || last.plan?.title) && <span> · {last.title || last.plan?.title}</span>}
          </div>
          {last.topics.length > 0 && (
            <div className="chips">
              {last.topics.map((t) => (
                <SkillChip key={t} id={t} />
              ))}
            </div>
          )}
          {last.homework && (
            <div>
              <span className="muted">ДЗ:</span> {last.homework}
            </div>
          )}
          <div className="row">
            <button className="btn btn-small btn-primary" onClick={() => startLesson(studentId)}>
              <Play size={13} aria-hidden="true" /> {last.date === today() ? 'Продолжить урок' : 'Начать урок'}
            </button>
            {last.date !== today() && (
              <Link className="btn btn-small" to={`/lessons/${last.id}`}>
                <FileText size={14} aria-hidden="true" /> {last.body ? 'План прошлого урока' : 'Написать план'}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="last-lesson">
          <p className="muted">Уроков пока не было.</p>
          <div className="row">
            <button className="btn btn-small btn-primary" onClick={() => startLesson(studentId)}>
              <Play size={13} aria-hidden="true" /> Начать урок
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function SkillCoverage({ lessons }: { lessons: Lesson[] }) {
  const counts = new Map<string, number>()
  for (const l of lessons) for (const t of l.topics) counts.set(t, (counts.get(t) ?? 0) + 1)

  return (
    <div className="coverage">
      {DOMAINS.map((d) => (
        <div key={d.id} className={`coverage-domain ${DOMAIN_TONE[d.id]}`}>
          <div className="coverage-title">{d.name}</div>
          <div className="chips">
            {d.skills.map((s) => {
              const n = counts.get(s.id) ?? 0
              return (
                <span key={s.id} className={`chip ${n ? 'chip-on' : 'chip-off'}`} title={`Уроков: ${n}`}>
                  {s.name}
                  {n > 0 && <b> ×{n}</b>}
                </span>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function ScoreList({ studentId }: { studentId: string }) {
  const { db, dispatch } = useStore()
  const scores = scoresOf(db, studentId).reverse()
  if (scores.length === 0) return null
  return (
    <table className="table compact">
      <thead>
        <tr>
          <th>Дата</th>
          <th>Тест</th>
          <th className="num">Балл</th>
          <th>Заметки</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {scores.map((s) => (
          <tr key={s.id}>
            <td>{formatDate(s.date)}</td>
            <td>{s.source || '—'}</td>
            <td className="num">
              <strong>{s.score}</strong>
            </td>
            <td className="muted">{s.notes}</td>
            <td className="actions">
              <button
                className="icon-btn"
                title="Удалить"
                onClick={() => confirm('Удалить результат теста?') && dispatch({ type: 'score/delete', id: s.id })}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function AddScoreForm({ student }: { student: Student }) {
  const { dispatch } = useStore()
  const [date, setDate] = useState(today())
  const [source, setSource] = useState('')
  const [score, setScore] = useState('')
  const [notes, setNotes] = useState('')

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const value = parseScore(score)
    if (value === null) return
    dispatch({
      type: 'score/upsert',
      score: { id: newId(), studentId: student.id, date, source: source.trim(), score: value, notes: notes.trim() },
    })
    setSource('')
    setScore('')
    setNotes('')
  }

  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <input
        className="input grow"
        placeholder="Тест (напр. Bluebook PT 4)"
        value={source}
        onChange={(e) => setSource(e.target.value)}
      />
      <input
        className="input score-input"
        type="number"
        min={200}
        max={800}
        step={10}
        placeholder="Балл"
        value={score}
        onChange={(e) => setScore(e.target.value)}
        required
      />
      <input className="input grow" placeholder="Заметки" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <button className="btn btn-primary" type="submit">
        Добавить тест
      </button>
    </form>
  )
}

function AddLessonForm({ student }: { student: Student }) {
  const { dispatch } = useStore()
  const { startLesson } = useQuickStart()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(today())
  const [duration, setDuration] = useState('60')
  const [topics, setTopics] = useState<string[]>([])
  const [homework, setHomework] = useState('')
  const [notes, setNotes] = useState('')
  const [paid, setPaid] = useState(false)

  if (!open) {
    return (
      <div className="row">
        <button className="btn btn-primary" onClick={() => startLesson(student.id)}>
          <Play size={15} aria-hidden="true" /> Начать урок
        </button>
        <button className="btn" onClick={() => setOpen(true)}>
          <Plus size={16} aria-hidden="true" /> Записать прошедший
        </button>
      </div>
    )
  }

  const toggle = (id: string) => setTopics((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    dispatch({
      type: 'lesson/upsert',
      lesson: {
        id: newId(),
        studentId: student.id,
        date,
        durationMin: Math.max(0, Number(duration) || 0),
        topics,
        homework: homework.trim(),
        notes: notes.trim(),
        paid,
      },
    })
    setTopics([])
    setHomework('')
    setNotes('')
    setPaid(false)
    setOpen(false)
  }

  return (
    <form className="lesson-form" onSubmit={onSubmit}>
      <div className="field-row">
        <label className="field">
          <span>Дата</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="field">
          <span>Длительность, мин</span>
          <input
            className="input"
            type="number"
            min={0}
            step={15}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
        <label className="field checkbox">
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
          <span>Оплачен</span>
        </label>
      </div>

      <div className="field">
        <span>Темы</span>
        <div className="chips">
          {SKILLS.map((s) => (
            <button
              type="button"
              key={s.id}
              className={`chip ${topics.includes(s.id) ? 'chip-on' : ''}`}
              onClick={() => toggle(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Домашнее задание</span>
        <input className="input" value={homework} onChange={(e) => setHomework(e.target.value)} />
      </label>
      <label className="field">
        <span>Заметки по уроку</span>
        <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      <div className="row">
        <button className="btn btn-primary" type="submit">
          Сохранить урок
        </button>
        <button className="btn" type="button" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  )
}

function LessonList({ lessons }: { lessons: Lesson[] }) {
  const { dispatch } = useStore()
  if (lessons.length === 0) return <p className="muted">Уроков пока не было.</p>

  return (
    <ul className="lessons">
      {lessons.map((l) => (
        <li key={l.id} className="lesson">
          <div className="lesson-head">
            <strong>{formatDate(l.date)}</strong>
            {(l.title || l.plan?.title) && <span>{l.title || l.plan?.title}</span>}
            <span className="muted">{l.durationMin} мин</span>
            <Link className="btn btn-small" to={`/lessons/${l.id}`} title="Открыть документ урока">
              <FileText size={14} aria-hidden="true" /> {l.body ? 'Документ' : 'Написать план'}
            </Link>
            <button
              className={`badge ${l.paid ? 'badge-active' : 'badge-unpaid'}`}
              title="Нажмите, чтобы переключить"
              onClick={() => dispatch({ type: 'lesson/upsert', lesson: { ...l, paid: !l.paid } })}
            >
              {l.paid ? 'оплачен' : 'не оплачен'}
            </button>
            <button
              className="icon-btn push-right"
              title="Удалить урок"
              onClick={() => confirm('Удалить урок?') && dispatch({ type: 'lesson/delete', id: l.id })}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          {l.topics.length > 0 && (
            <div className="chips">
              {l.topics.map((t) => (
                <SkillChip key={t} id={t} />
              ))}
            </div>
          )}
          {l.homework && (
            <div>
              <span className="muted">ДЗ:</span> {l.homework}
            </div>
          )}
          {l.notes && <div className="muted">{l.notes}</div>}
        </li>
      ))}
    </ul>
  )
}
