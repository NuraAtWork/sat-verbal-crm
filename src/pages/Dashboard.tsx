import { BookOpenCheck, FileText, GraduationCap, Play, Plus, TrendingUp, Users, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuickStart } from '../quickStart'
import { Avatar } from '../components/Avatar'
import { ExamPill } from '../components/ExamPill'
import { SkillChip } from '../components/SkillChip'
import { VocabOverview } from '../components/VocabOverview'
import { addDays, formatDate, plural, today } from '../dates'
import { demoDb } from '../demo'
import { latestScore } from '../db'
import { useStore } from '../useStore'

/** «Доброе утро / день / вечер» и «воскресенье, 29 ноября» — Обзор встречает, а не отчитывается (docs/DESIGN.md). */
function welcome(): { title: string; date: string } {
  const now = new Date()
  const h = now.getHours()
  const title =
    h >= 5 && h < 12 ? 'Доброе утро' : h >= 12 && h < 18 ? 'Добрый день' : h >= 18 && h < 23 ? 'Добрый вечер' : 'Доброй ночи'
  return { title, date: now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }) }
}

export function Dashboard() {
  const { db, dispatch, sync } = useStore()
  const { openQuickStart } = useQuickStart()
  const t = today()
  const weekAgo = addDays(t, -7)

  const active = db.students.filter((s) => s.status === 'active')
  const leads = db.students.filter((s) => s.status === 'lead')
  const lessonsThisWeek = db.lessons.filter((l) => l.date > weekAgo && l.date <= t)
  const lessonsToday = db.lessons.filter((l) => l.date === t).length
  const hello = welcome()
  const unpaid = db.lessons.filter((l) => !l.paid)

  const gains = db.students
    .map((s) => {
      const last = latestScore(db, s.id)
      return s.baselineScore !== null && last !== null ? last - s.baselineScore : null
    })
    .filter((g): g is number => g !== null)
  const avgGain = gains.length ? Math.round(gains.reduce((a, b) => a + b, 0) / gains.length) : null

  const upcomingExams = db.students
    .filter((s) => s.examDate && s.examDate >= t && s.status !== 'finished')
    .sort((a, b) => a.examDate.localeCompare(b.examDate))
    .slice(0, 5)

  const recentLessons = [...db.lessons].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  const studentName = (id: string) => db.students.find((s) => s.id === id)?.name ?? '—'

  if (db.students.length === 0) {
    return (
      <div className="page">
        <h1>Обзор</h1>
        <div className="card empty">
          <span className="empty-icon" aria-hidden="true">
            <GraduationCap size={22} />
          </span>
          <h2>Добавьте первого ученика</h2>
          <p className="muted">
            Здесь появятся активные ученики, ближайшие экзамены, уроки и сданные задания.
          </p>
          <div className="row">
            <Link className="btn btn-primary" to="/students/new">
              <Plus size={16} aria-hidden="true" /> Добавить ученика
            </Link>
            {sync.mode === 'local' && db.materials.length === 0 && (
              <button className="btn" onClick={() => dispatch({ type: 'db/replace', db: demoDb() })}>
                Загрузить демо-данные
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{hello.title}</h1>
          <p className="page-sub">
            {hello.date}
            {lessonsToday > 0 && ` · сегодня ${lessonsToday} ${plural(lessonsToday, 'урок', 'урока', 'уроков')}`}
          </p>
        </div>
        <div className="row">
          <Link className="btn" to="/students/new">
            <Plus size={16} aria-hidden="true" /> Ученик
          </Link>
          <button className="btn btn-primary" onClick={() => openQuickStart()}>
            <Play size={15} aria-hidden="true" /> Начать урок
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="stat tone-violet">
          <span className="stat-icon" aria-hidden="true">
            <Users size={19} />
          </span>
          <span className="stat-value">{active.length}</span>
          <span className="stat-label">Активные ученики</span>
        </div>
        <div className="stat tone-sky">
          <span className="stat-icon" aria-hidden="true">
            <BookOpenCheck size={19} />
          </span>
          <span className="stat-value">{lessonsThisWeek.length}</span>
          <span className="stat-label">Уроков за 7 дней</span>
        </div>
        <div className="stat tone-teal">
          <span className="stat-icon" aria-hidden="true">
            <TrendingUp size={19} />
          </span>
          <span className="stat-value">{avgGain === null ? '—' : `${avgGain > 0 ? '+' : ''}${avgGain}`}</span>
          <span className="stat-label">Средний прирост R&W</span>
        </div>
        <div className="stat tone-amber">
          <span className="stat-icon" aria-hidden="true">
            <Wallet size={19} />
          </span>
          <span className="stat-value">{unpaid.length}</span>
          <span className="stat-label">Неоплаченные уроки</span>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Ближайшие экзамены</h2>
          {upcomingExams.length === 0 ? (
            <p className="muted">Нет запланированных экзаменов.</p>
          ) : (
            <ul className="list people">
              {upcomingExams.map((s) => (
                <li key={s.id}>
                  <Avatar id={s.id} name={s.name} />
                  <div className="people-main">
                    <Link to={`/students/${s.id}`}>{s.name}</Link>
                    <span className="muted">{formatDate(s.examDate)}</span>
                  </div>
                  <ExamPill date={s.examDate} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>Последние уроки</h2>
          {recentLessons.length === 0 ? (
            <p className="muted">Уроков пока не было.</p>
          ) : (
            <ul className="list people">
              {recentLessons.map((l) => (
                <li key={l.id}>
                  <Avatar id={l.studentId} name={studentName(l.studentId)} />
                  <div className="people-main">
                    <Link to={`/students/${l.studentId}/lessons`}>{studentName(l.studentId)}</Link>
                    <span className="people-meta">
                      <span className="muted">
                        {formatDate(l.date)}
                        {l.title && ` · ${l.title}`}
                      </span>
                      {l.topics.map((t) => (
                        <SkillChip key={t} id={t} />
                      ))}
                    </span>
                  </div>
                  <Link className="doc-link" to={`/lessons/${l.id}`} title="Документ урока" aria-label="Документ урока">
                    <FileText size={15} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <VocabOverview />

      {leads.length > 0 && (
        <section className="card">
          <h2>Заявки</h2>
          <ul className="list people">
            {leads.map((s) => (
              <li key={s.id}>
                <Avatar id={s.id} name={s.name} />
                <div className="people-main">
                  <Link to={`/students/${s.id}`}>{s.name}</Link>
                  <span className="muted">{s.contact || 'без контакта'}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
