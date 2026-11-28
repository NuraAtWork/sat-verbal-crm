import { useEffect, type MouseEvent as ReactMouseEvent, type RefObject } from 'react'

/** Закрыть всплывающее окно по клику мимо или по Esc. */
export function useDismiss(ref: RefObject<HTMLElement | null>, active: boolean, onClose: () => void) {
  useEffect(() => {
    if (!active) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, active, onClose])
}

/** Кнопки панелей не забирают фокус у документа — выделение остаётся на месте. */
export const keepFocus = (e: ReactMouseEvent) => {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
}
