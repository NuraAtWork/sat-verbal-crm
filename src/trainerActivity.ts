import type { SupabaseClient } from '@supabase/supabase-js'
import { STRONG_FROM, WEAK_BELOW } from './analytics'
import { addDays } from './dates'

// Активность ученика в тренажёрах по дням: данные двух календарей в отчёте (src/report.ts).
// Дни приходят уже по часовому поясу ученика (RPC trainer_activity).

export type TrainerFilter = 'all' | 'vocab' | 'grammar'

export interface ActivityDay {
  trainer: TrainerFilter
  /** YYYY-MM-DD */
  day: string
  /** Ответы без карточек новых слов и правил */
  reviews: number
  correct: number
}

export interface TrainerActivityData {
  tz: string
  today: string
  vocab_since: string | null
  grammar_since: string | null
  days: ActivityDay[]
}

export async function fetchTrainerActivity(sb: SupabaseClient, studentId: string): Promise<TrainerActivityData> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const { data, error } = await sb.rpc('trainer_activity', { p_student_id: studentId, p_tz: tz })
  if (error) throw new Error(error.message)
  return data as TrainerActivityData
}

/** Нижние границы четырёх ступеней цвета «ответов за день» (оба тренажёра вместе). */
export const VOLUME_STEPS = [1, 10, 25, 50]

/** Границы точности: ниже 70% — слабо, от 85% — сильно (как в аналитике навыков). */
export const ACCURACY_STEPS = [0, 0.5, WEAK_BELOW, STRONG_FROM]

/** При меньшем числе ответов процент за день случаен — ячейка остаётся нейтральной. */
export const MIN_DAY_ANSWERS = 5

/** Номер ступени (1–4), в которую попадает значение. */
export const stepOf = (value: number, steps: number[]) => Math.max(1, steps.filter((s) => value >= s).length)

/** С какого дня считать пропуски: включение тренера или первый ответ, что раньше. */
export function activitySince(data: TrainerActivityData, filter: TrainerFilter): string | null {
  const starts = [
    filter !== 'grammar' ? data.vocab_since : null,
    filter !== 'vocab' ? data.grammar_since : null,
    data.days.find((d) => d.trainer === filter)?.day ?? null,
  ].filter((d): d is string => d !== null)
  return starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : null
}

/** Понедельник недели, в которую входит день. */
function mondayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return addDays(iso, -((new Date(y, m - 1, d).getDay() + 6) % 7))
}

/** Недели (понедельники) от since до today включительно, старые — первыми. */
export function weeksBetween(since: string, today: string): string[] {
  const weeks: string[] = []
  for (let w = mondayOf(since); w <= today; w = addDays(w, 7)) weeks.push(w)
  return weeks
}
