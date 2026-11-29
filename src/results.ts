// Оценка результата для страниц ученика (тренеры, итог задания): одни пороги везде (docs/DESIGN.md, разделы 11–13).
// Пороги совпадают с «слабым / сильным навыком» в Аналитике кабинета и в src/analytics.ts.

export const GOOD_FROM = 85
export const WEAK_BELOW = 70

/** Тон по доле верных: ≥ 85% — зелёный, < 70% — тёплый, между — без тона (null — нет данных). */
export function resultTone(pct: number | null): string {
  if (pct === null) return ''
  return pct >= GOOD_FROM ? 'tone-green' : pct < WEAK_BELOW ? 'tone-amber' : ''
}

/** Заголовок итога по доле верных; low — что сказать ниже 70% (у тренера и у задания по-разному). */
export function resultTitle(pct: number | null, low: string): string {
  if (pct === null || pct >= GOOD_FROM) return 'Отлично!'
  return pct >= WEAK_BELOW ? 'Хорошая работа' : low
}

/** Клетка палитры разбора: верно / неверно / пропуск (пропуск — не ошибка, а «не ответил»). */
export function reviewCell(r: { is_correct: boolean; answer: string | null }): string {
  return r.is_correct ? 'pcell-ok' : r.answer ? 'pcell-bad' : 'pcell-skip'
}
