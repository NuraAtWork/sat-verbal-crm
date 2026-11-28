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
      disabled?: boolean
      danger?: boolean
      onSelect?: () => void
      sub?: MenuItem[]
    }

export function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  return (
    <div className="gd-menu" role="menu" onMouseDown={keepFocus}>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="gd-menu-sep" role="separator" />
        ) : (
          <div key={i} className={it.sub ? 'gd-menu-item has-sub' : 'gd-menu-item'}>
            <button
              type="button"
              role="menuitem"
              disabled={it.disabled}
              className={it.danger ? 'is-danger' : undefined}
              onClick={() => {
                if (it.sub || !it.onSelect) return
                onDone()
                it.onSelect()
              }}
            >
              <span className="gd-menu-icon" aria-hidden="true">
                {it.checked ? <Check size={16} /> : it.icon}
              </span>
              <span className="gd-menu-label">{it.label}</span>
              {it.keys && <span className="gd-menu-keys">{it.keys}</span>}
              {it.sub && <ChevronRight size={16} className="gd-menu-arrow" aria-hidden="true" />}
            </button>
            {it.sub && (
              <div className="gd-submenu">
                <MenuList items={it.sub} onDone={onDone} />
              </div>
            )}
          </div>
        ),
      )}
    </div>
  )
}

/** Строка меню «Файл · Правка · Вид …»: открытое меню переключается наведением, как в Google Docs. */
export function MenuBar({ menus }: { menus: { label: string; items: MenuItem[] }[] }) {
  const [open, setOpen] = useState<number | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open !== null, () => setOpen(null))

  return (
    <div className="gd-menubar" ref={ref} role="menubar" onMouseDown={keepFocus}>
      {menus.map((m, i) => (
        <div key={m.label} className="gd-menubar-slot">
          <button
            type="button"
            className={open === i ? 'gd-menubar-btn is-open' : 'gd-menubar-btn'}
            aria-haspopup="menu"
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
            onMouseEnter={() => open !== null && setOpen(i)}
          >
            {m.label}
          </button>
          {open === i && <MenuList items={m.items} onDone={() => setOpen(null)} />}
        </div>
      ))}
    </div>
  )
}

/** Кнопка панели инструментов с выпадающим окном. */
export function DropButton(props: {
  label: string
  button: ReactNode
  className?: string
  panelClass?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  return (
    <div className="gd-drop" ref={ref}>
      <button
        type="button"
        className={`gd-tb ${props.className ?? ''} ${open ? 'is-on' : ''}`}
        title={props.label}
        aria-label={props.label}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {props.button}
      </button>
      {open && (
        <div className={`gd-pop ${props.panelClass ?? ''}`} onMouseDown={keepFocus}>
          {props.children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

/** Кнопка панели инструментов. */
export function Tb(props: {
  label: string
  keys?: string
  on?: boolean
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  const title = props.keys ? `${props.label} (${props.keys})` : props.label
  return (
    <button
      type="button"
      className={`gd-tb ${props.on ? 'is-on' : ''} ${props.className ?? ''}`}
      title={title}
      aria-label={props.label}
      aria-pressed={props.on}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}
