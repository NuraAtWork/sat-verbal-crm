import { avatarTone, initials } from '../quickStart'

/** Цветной кружок с инициалами ученика; цвет постоянный по id (docs/DESIGN.md, «Люди с лицами»). */
export function Avatar({ id, name, size }: { id: string; name: string; size?: 'lg' }) {
  return (
    <span className={`person-avatar ${avatarTone(id)}${size ? ` is-${size}` : ''}`} aria-hidden="true">
      {initials(name)}
    </span>
  )
}
