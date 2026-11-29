import { daysUntil, describeExam } from '../dates'

/** Сколько осталось до экзамена: близкий (≤ 14 дней) — тёплая плашка, дальний — нейтральная, прошедший — бледный текст. */
const EXAM_SOON_DAYS = 14

export function ExamPill({ date }: { date: string }) {
  if (!date) return <span className="muted">—</span>
  const n = daysUntil(date)
  const cls = n < 0 ? 'is-past' : n <= EXAM_SOON_DAYS ? 'tone-amber' : ''
  return <span className={`exam-pill ${cls}`}>{describeExam(date)}</span>
}
