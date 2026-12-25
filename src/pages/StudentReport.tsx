import { Download, Printer } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { computeAnalytics, loadSetMeta, type SetMeta } from '../analytics'
import { addDays, today, toIsoDate } from '../dates'
import { lessonsOf, scoresOf } from '../db'
import { fetchGrammarStats, type GrammarStats } from '../grammar'
import { downloadFile } from '../lessonDoc/editor'
import { buildReportHtml } from '../report'
import { listAssignments } from '../sets'
import { supabase } from '../supabase'
import { activitySince, fetchTrainerActivity, type TrainerActivityData } from '../trainerActivity'
import type { Assignment } from '../types'
import { useStore } from '../useStore'
import { fetchVocabStats, type VocabStats } from '../vocab'
import '../report.css'

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Период отчёта в неделях; 0 — всё время. */
const PERIODS = [
  { weeks: 2, label: '2 недели' },
  { weeks: 4, label: '4 недели' },
  { weeks: 8, label: '8 недель' },
  { weeks: 0, label: 'Всё время' },
]

interface CloudData {
  studentId: string
  activity: TrainerActivityData | null
  vocab: VocabStats | null
  grammar: GrammarStats | null
  assignments: Assignment[]
  sets: Map<string, SetMeta>
  errors: string[]
}

/** Отчёт по ученику: предпросмотр того самого HTML-файла, который скачивается. */
export function StudentReport() {
  const { id = '' } = useParams()
  const { db, sync } = useStore()
  const student = db.students.find((s) => s.id === id)
  const [weeks, setWeeks] = useState(4)
  const [cloud, setCloud] = useState<CloudData | null>(null)
  const [height, setHeight] = useState(600)
  const frame = useRef<HTMLIFrameElement>(null)
  const isCloud = sync.mode === 'cloud' && !!supabase

  useEffect(() => {
    if (!isCloud || !supabase || !id) return
    const sb = supabase
    let cancelled = false
    const errors: string[] = []
    // раздел, который не загрузился, в отчёт не попадает, а страница об этом предупреждает
    const load = <T,>(what: string, p: Promise<T>): Promise<T | null> =>
      p.catch((e: unknown) => {
        errors.push(`${what}: ${errText(e)}`)
        return null
      })
    const assignments = listAssignments(sb, id).then(async (list) => ({
      list,
      sets: await loadSetMeta(sb, list.filter((a) => a.submittedAt).map((a) => a.setId)),
    }))
    Promise.all([
      load('активность в тренажёрах', fetchTrainerActivity(sb, id)),
      load('слова', fetchVocabStats(sb, id)),
      load('грамматика', fetchGrammarStats(sb, id)),
      load('задания', assignments),
    ]).then(([activity, vocab, grammar, done]) => {
      if (cancelled) return
      setCloud({ studentId: id, activity, vocab, grammar, assignments: done?.list ?? [], sets: done?.sets ?? new Map(), errors })
    })
    return () => {
      cancelled = true
    }
  }, [isCloud, id])

  const data = cloud?.studentId === id ? cloud : null
  const html = useMemo(() => {
    if (!student || (isCloud && !data)) return ''
    const lessons = lessonsOf(db, student.id)
    const scores = scoresOf(db, student.id)
    const activity = data?.activity ?? null
    const to = activity?.today ?? today()
    const starts = [
      student.startDate,
      activity ? activitySince(activity, 'all') : null,
      ...lessons.map((l) => l.date),
      ...scores.map((s) => s.date),
    ].filter((d): d is string => !!d && d <= to)
    const first = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : to
    const start = weeks ? addDays(to, 1 - weeks * 7) : first
    // отчёт не начинается раньше первого занятия
    const from = start < first ? first : start
    const submitted = (data?.assignments ?? [])
      .filter((a) => {
        const day = a.submittedAt && toIsoDate(new Date(a.submittedAt))
        return !!day && day >= from && day <= to
      })
      .sort((a, b) => (a.submittedAt! < b.submittedAt! ? -1 : 1))
    const materialOf = (setId: string) => db.materials.find((m) => m.setId === setId)
    return buildReportHtml({
      student,
      from,
      to,
      activity,
      vocab: data?.vocab ?? null,
      grammar: data?.grammar ?? null,
      submitted,
      analytics: data ? computeAnalytics(submitted, data.sets, (setId) => materialOf(setId)?.skills ?? []) : null,
      pending: (data?.assignments ?? []).filter((a) => !a.submittedAt).length,
      titleOf: (setId) => materialOf(setId)?.title ?? 'Сет',
      lessons,
      scores,
    })
  }, [db, student, isCloud, data, weeks])

  // высота предпросмотра — по содержимому, чтобы не было второй прокрутки
  const fit = () => {
    const doc = frame.current?.contentDocument
    // + 2 px — рамка самого iframe
    if (doc?.body) setHeight(doc.body.offsetHeight + 2)
  }
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [html])

  if (!student) {
    return (
      <div className="page">
        <p>Ученик не найден.</p>
        <Link to="/students">← К списку</Link>
      </div>
    )
  }

  const fileName = `Отчёт ${student.name} ${today()}`.replace(/[\\/:*?"<>|]+/g, ' ')

  return (
    <div className="page">
      <Link className="back" to={`/students/${student.id}`}>
        ← {student.name}
      </Link>
      <div className="page-head report-head">
        <h1>Отчёт</h1>
        <div className="row">
          <div className="report-periods" role="group" aria-label="Период отчёта">
            {PERIODS.map((p) => (
              <button key={p.weeks} type="button" aria-pressed={weeks === p.weeks} onClick={() => setWeeks(p.weeks)}>
                {p.label}
              </button>
            ))}
          </div>
          <button className="btn" disabled={!html} onClick={() => frame.current?.contentWindow?.print()}>
            <Printer size={15} aria-hidden="true" /> Печать
          </button>
          <button
            className="btn btn-primary"
            disabled={!html}
            onClick={() => downloadFile(`${fileName}.html`, 'text/html;charset=utf-8', html)}
          >
            <Download size={15} aria-hidden="true" /> Скачать HTML
          </button>
        </div>
      </div>
      {!!data?.errors.length && (
        <p className="error-text">Часть данных не загрузилась и в отчёт не вошла — {data.errors.join('; ')}.</p>
      )}
      {html ? (
        <iframe
          ref={frame}
          className="report-frame"
          title={`Отчёт: ${student.name}`}
          sandbox="allow-same-origin allow-modals"
          srcDoc={html}
          style={{ height }}
          onLoad={fit}
        />
      ) : (
        <p className="muted">Собираю отчёт…</p>
      )}
    </div>
  )
}
