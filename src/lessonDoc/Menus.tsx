import { Check, ChevronRight } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { keepFocus, useDismiss } from './popup'

export type MenuItem =
  | 'sep'
  | {
      label: string
      icon?: ReactNode
      keys?: string
      checked?: boolean
      danger?: boolean
      onSelect?: () => void
      sub?: MenuItem[]
    }

export function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  return (
    <div className="ld-menu" role="menu" onMouseDown={keepFocus}>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="ld-menu-sep" role="separator" />
        ) : (
          <div key={i} className={it.sub ? 'ld-menu-item has-sub' : 'ld-menu-item'}>
            <button
              type="button"
              role="menuitem"
              className={it.danger ? 'is-danger' : undefined}
              onClick={() => {
                if (it.sub || !it.onSelect) return
                onDone()
                it.onSelect()
              }}
            >
              <span className="ld-menu-icon" aria-hidden="true">
                {it.checked ? <Check size={15} /> : it.icon}
              </span>
              <span className="ld-menu-label">{it.label}</span>
              {it.keys && <span className="ld-menu-keys">{it.keys}</span>}
              {it.sub && <ChevronRight size={15} className="ld-menu-arrow" aria-hidden="true" />}
            </button>
            {it.sub && (
              <div className="ld-submenu">
                <MenuList items={it.sub} onDone={onDone} />
              </div>
            )}
          </div>
        ),
      )}
    </div>
  )
}

/** Кнопка с выпадающим окном (панель инструментов, меню «Ещё»). */
export function DropButton(props: {
  label: string
  button: ReactNode
  className?: string
  align?: 'left' | 'right'
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  return (
    <div className="ld-drop" ref={ref}>
      <button
        type="button"
        className={`${props.className ?? 'ld-tb'} ${open ? 'is-on' : ''}`}
        title={props.label}
        aria-label={props.label}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {props.button}
      </button>
      {open && (
        <div className={`ld-pop ${props.align === 'right' ? 'is-right' : ''}`} onMouseDown={keepFocus}>
          {props.children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

/** Кнопка панели инструментов. */
export function Tb(props: { label: string; keys?: string; on?: boolean; onClick: () => void; children: ReactNode }) {
  const title = props.keys ? `${props.label} (${props.keys})` : props.label
  return (
    <button
      type="button"
      className={props.on ? 'ld-tb is-on' : 'ld-tb'}
      title={title}
      aria-label={props.label}
      aria-pressed={props.on}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}
