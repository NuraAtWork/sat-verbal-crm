import { createContext, useContext } from 'react'

export interface PickOptions {
  title?: string
  hint?: string
  /** Что сделать с выбранным учеником; по умолчанию — начать урок */
  onPick?: (studentId: string) => void
}

interface QuickStartValue {
  /** Окно «Начать урок» — выбор ученика (или другое действие с выбранным учеником) */
  openQuickStart: (opts?: PickOptions) => void
  /** Сразу начать урок этого ученика (сегодняшний уже есть — открыть его) */
  startLesson: (studentId: string) => void
}

export const QuickStartContext = createContext<QuickStartValue | null>(null)

export function useQuickStart(): QuickStartValue {
  const v = useContext(QuickStartContext)
  if (!v) throw new Error('useQuickStart вне QuickStartProvider')
  return v
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}
