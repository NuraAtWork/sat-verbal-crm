import { skillName, skillTone } from '../sat'

/** Навык-тема урока в цвете своего домена. */
export function SkillChip({ id }: { id: string }) {
  return <span className={`chip small ${skillTone(id)}`}>{skillName(id)}</span>
}
