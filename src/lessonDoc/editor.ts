import DOMPurify from 'dompurify'

/*
 * Команды редактора документа урока (contentEditable + document.execCommand).
 * execCommand устарел, но во всех браузерах работает и даёт родную историю отмены (Ctrl+Z).
 */

/** Стили абзаца. Название документа — заголовок страницы, поэтому в тексте три уровня заголовков. */
export const BLOCK_STYLES = [
  { id: 'p', label: 'Текст', tag: 'p', keys: 'Ctrl+Alt+0' },
  { id: 'h1', label: 'Заголовок 1', tag: 'h1', keys: 'Ctrl+Alt+1' },
  { id: 'h2', label: 'Заголовок 2', tag: 'h2', keys: 'Ctrl+Alt+2' },
  { id: 'h3', label: 'Заголовок 3', tag: 'h3', keys: 'Ctrl+Alt+3' },
] as const

export type BlockStyleId = (typeof BLOCK_STYLES)[number]['id']

/** Цвета текста и выделения — немного, в тонах CRM; бумага всегда светлая, поэтому они читаются и в тёмной теме. */
export const TEXT_COLORS = [
  { value: '#6e7180', label: 'Серый' },
  { value: '#d93f3f', label: 'Красный' },
  { value: '#b26a00', label: 'Оранжевый' },
  { value: '#1f8a5b', label: 'Зелёный' },
  { value: '#2f6fd6', label: 'Синий' },
  { value: '#5b5bd6', label: 'Индиго' },
  { value: '#7c4dde', label: 'Фиолетовый' },
]
export const HIGHLIGHTS = [
  { value: '#fff3a8', label: 'Жёлтый' },
  { value: '#d7f3e3', label: 'Зелёный' },
  { value: '#dbe8ff', label: 'Синий' },
  { value: '#eeeefd', label: 'Индиго' },
  { value: '#fde2e2', label: 'Красный' },
  { value: '#ffe6cc', label: 'Оранжевый' },
]

const BLOCK_SEL = 'p, h1, h2, h3, h4, li, blockquote, div'

export function exec(cmd: string, value?: string) {
  document.execCommand(cmd, false, value)
}

/** Команды цвета и шрифта — через style, а не через <font>. */
function execCss(cmd: string, value: string) {
  exec('styleWithCSS', 'true')
  exec(cmd, value)
  exec('styleWithCSS', 'false')
}

export function selectionIn(root: HTMLElement): Range | null {
  const sel = document.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const r = sel.getRangeAt(0)
  return root.contains(r.commonAncestorContainer) ? r : null
}

export function restoreRange(range: Range | null) {
  if (!range) return
  const sel = document.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

const elementOf = (node: Node | null): HTMLElement | null =>
  node instanceof HTMLElement ? node : (node?.parentElement ?? null)

/** Абзацы (самые вложенные блоки), которые задевает выделение. */
export function selectedBlocks(root: HTMLElement): HTMLElement[] {
  const range = selectionIn(root)
  if (!range) return []
  const start = elementOf(range.startContainer)?.closest(BLOCK_SEL)
  const all = Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SEL)).filter(
    (el) => !el.querySelector(BLOCK_SEL) && range.intersectsNode(el),
  )
  if (all.length) return all
  return start && root.contains(start) && start !== root ? [start as HTMLElement] : []
}

/** Пустой документ: один абзац, чтобы ввод шёл в <p>, а не текстом прямо в корень. */
export function ensureParagraph(root: HTMLElement) {
  if (!root.firstElementChild) root.innerHTML = '<p><br></p>'
}

export function setBlockStyle(root: HTMLElement, id: BlockStyleId) {
  const style = BLOCK_STYLES.find((s) => s.id === id)
  if (!style) return
  exec('formatBlock', `<${style.tag}>`)
  for (const el of selectedBlocks(root)) {
    if (el.tagName === 'LI') continue
    el.classList.remove('ds-title', 'ds-subtitle')
    if (!el.className) el.removeAttribute('class')
  }
}

export function blockStyleOf(el: HTMLElement | null): BlockStyleId {
  const block = el?.closest('h1, h2, h3, h4, p')
  if (!block) return 'p'
  const tag = block.tagName.toLowerCase()
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') return tag
  if (tag === 'h4') return 'h3'
  return 'p'
}

export function setColor(color: string) {
  execCss('foreColor', color)
}

export function setHighlight(color: string | null) {
  execCss('hiliteColor', color ?? 'transparent')
}

export function setAlign(align: 'left' | 'center' | 'right' | 'justify') {
  const cmd = { left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', justify: 'justifyFull' }[align]
  exec(cmd)
}

/** Отступ абзаца шагами по 1,27 см (как Tab в Google Docs); в списке — вложенность. */
export function indent(root: HTMLElement, dir: 1 | -1) {
  const blocks = selectedBlocks(root)
  if (blocks.some((b) => b.closest('li'))) {
    exec(dir > 0 ? 'indent' : 'outdent')
    return
  }
  for (const el of blocks) {
    const now = parseFloat(el.style.marginLeft) || 0
    const next = Math.max(0, now + dir * 36)
    el.style.marginLeft = next ? `${next}pt` : ''
    if (!el.getAttribute('style')) el.removeAttribute('style')
  }
}

export type ListKind = 'ul' | 'ol' | 'check'

export function listOf(el: HTMLElement | null): ListKind | null {
  const list = el?.closest('ul, ol')
  if (!list) return null
  if (list.tagName === 'OL') return 'ol'
  return list.classList.contains('checklist') ? 'check' : 'ul'
}

function currentList(root: HTMLElement): HTMLElement | null {
  const r = selectionIn(root)
  const list = elementOf(r?.startContainer ?? null)?.closest('ul, ol') as HTMLElement | null
  return list && root.contains(list) ? list : null
}

/** Списки: маркированный, нумерованный и чек-лист (ul.checklist). Повторное нажатие убирает список. */
export function toggleList(root: HTMLElement, kind: ListKind) {
  const now = listOf(elementOf(selectionIn(root)?.startContainer ?? null))
  if (kind === 'ol') {
    exec('insertOrderedList')
    return
  }
  if (kind === 'ul') {
    if (now === 'check') currentList(root)?.classList.remove('checklist')
    else exec('insertUnorderedList')
    return
  }
  if (now === 'check') {
    exec('insertUnorderedList')
    return
  }
  if (now !== 'ul') exec('insertUnorderedList')
  currentList(root)?.classList.add('checklist')
}

/** Ссылка, внутри которой стоит курсор. */
export function linkAt(root: HTMLElement): HTMLAnchorElement | null {
  const r = selectionIn(root)
  const a = elementOf(r?.startContainer ?? null)?.closest('a')
  return a && root.contains(a) ? (a as HTMLAnchorElement) : null
}

/** Адрес ссылки: без протокола считаем https; #/… — страница CRM. */
export function normalizeUrl(raw: string): string | null {
  const v = raw.trim()
  if (!v) return null
  if (v.startsWith('#/')) return v
  if (/^(https?:|mailto:)/i.test(v)) return v
  if (/^[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(v)) return `https://${v}`
  return null
}

export function insertLink(url: string, text: string, range: Range | null) {
  restoreRange(range)
  const sel = document.getSelection()
  if (!sel || sel.isCollapsed) {
    const label = text.trim() || url
    exec('insertHTML', `<a href="${escapeAttr(url)}">${escapeText(label)}</a>`)
  } else {
    exec('createLink', url)
  }
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;')

export interface FormatState {
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  block: BlockStyleId
  align: 'left' | 'center' | 'right' | 'justify'
  list: ListKind | null
  /** Цвет текста и выделения под курсором (#rrggbb; выделения нет — '') */
  color: string
  highlight: string
}

export const EMPTY_FORMAT: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  block: 'p',
  align: 'left',
  list: null,
  color: '',
  highlight: '',
}

const state = (cmd: string) => {
  try {
    return document.queryCommandState(cmd)
  } catch {
    return false
  }
}

/** Что сейчас под курсором — для подсветки кнопок панели. */
export function readFormat(root: HTMLElement): FormatState {
  const r = selectionIn(root)
  if (!r) return EMPTY_FORMAT
  const el = elementOf(r.startContainer)
  if (!el) return EMPTY_FORMAT
  const cs = getComputedStyle(el)
  const block = el.closest(BLOCK_SEL) as HTMLElement | null
  const bcs = block ? getComputedStyle(block) : cs
  const align =
    bcs.textAlign === 'center' || bcs.textAlign === 'right' || bcs.textAlign === 'justify' ? bcs.textAlign : 'left'
  return {
    bold: state('bold'),
    italic: state('italic'),
    underline: state('underline'),
    strike: state('strikeThrough'),
    block: blockStyleOf(el),
    align,
    list: listOf(el),
    color: colorOf(el, root),
    highlight: highlightOf(el, root),
  }
}

function toHex(css: string): string {
  const m = css.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/)
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return ''
  return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
}

/** Цвет, заданный в самом тексте (а не цвет абзаца по умолчанию). */
function colorOf(el: HTMLElement, root: HTMLElement): string {
  for (let cur: HTMLElement | null = el; cur && cur !== root; cur = cur.parentElement) {
    if (cur.style.color) return toHex(getComputedStyle(cur).color)
  }
  return ''
}

function highlightOf(el: HTMLElement, root: HTMLElement): string {
  for (let cur: HTMLElement | null = el; cur && cur !== root; cur = cur.parentElement) {
    const c = toHex(getComputedStyle(cur).backgroundColor)
    if (c) return c
  }
  return ''
}

// --- Чистка HTML: при вставке, загрузке и сохранении ---

const STYLE_KEEP = new Set([
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
  'color',
  'background-color',
  'text-align',
  'margin-left',
])
const CLASS_KEEP = new Set(['ds-title', 'ds-subtitle', 'checklist', 'checked'])
const TAGS = [
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'span',
  'a',
  'ul',
  'ol',
  'li',
  'hr',
  'blockquote',
  'div',
  'font',
]

/**
 * Только текст и его оформление: абзацы, заголовки, списки, ссылки, линии, цвет, шрифт, размер,
 * выравнивание. Таблицы, картинки, скрипты и чужие классы отбрасываются.
 */
export function cleanDocHtml(html: string): string {
  const frag = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: TAGS,
    ALLOWED_ATTR: ['href', 'style', 'class', 'color', 'face'],
    RETURN_DOM_FRAGMENT: true,
  })
  const doc = document.implementation.createHTMLDocument('')
  const root = doc.createElement('div')
  root.appendChild(doc.importNode(frag, true))

  // h4–h6 → h3 (в меню три уровня заголовков), <div> → <p>
  root.querySelectorAll('h4, h5, h6, div').forEach((el) => {
    const tag = el.tagName === 'DIV' ? (el.querySelector('p, h1, h2, h3, ul, ol, div') ? null : 'p') : 'h3'
    if (!tag) {
      el.replaceWith(...Array.from(el.childNodes))
      return
    }
    const next = doc.createElement(tag)
    for (const a of Array.from(el.attributes)) next.setAttribute(a.name, a.value)
    while (el.firstChild) next.appendChild(el.firstChild)
    el.replaceWith(next)
  })

  root.querySelectorAll<HTMLElement>('*').forEach((el) => {
    const style = el.getAttribute('style')
    if (style !== null) {
      const kept: string[] = []
      for (const part of style.split(';')) {
        const i = part.indexOf(':')
        if (i < 0) continue
        const prop = part.slice(0, i).trim().toLowerCase()
        const value = part.slice(i + 1).trim()
        if (!STYLE_KEEP.has(prop) || !value || /url\(|expression/i.test(value)) continue
        if (prop === 'background-color' && /transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(value)) continue
        kept.push(`${prop}: ${value}`)
      }
      if (kept.length) el.setAttribute('style', kept.join('; '))
      else el.removeAttribute('style')
    }
    const cls = Array.from(el.classList).filter((c) => CLASS_KEEP.has(c))
    if (cls.length) el.setAttribute('class', cls.join(' '))
    else el.removeAttribute('class')
    if (el.tagName === 'A') {
      const href = normalizeUrl(el.getAttribute('href') ?? '')
      if (href) el.setAttribute('href', href)
      else el.removeAttribute('href')
    }
  })

  // Google Docs оборачивает всю вставку в <b style="font-weight:normal"> — это не жирный.
  root.querySelectorAll<HTMLElement>('b, strong').forEach((el) => {
    if (/^(normal|[1-4]00)$/.test(el.style.fontWeight)) el.replaceWith(...Array.from(el.childNodes))
  })
  // Список внутри абзаца (так иногда делает браузер) — абзац снимаем.
  root.querySelectorAll('p').forEach((el) => {
    if (el.querySelector('p, ul, ol, h1, h2, h3, hr')) el.replaceWith(...Array.from(el.childNodes))
  })
  // Совсем пустые абзацы (даже без <br>) не видны — остаются от списков и заголовков.
  root.querySelectorAll('p:empty').forEach((el) => el.remove())
  // Пустые span без стилей — просто текст.
  root.querySelectorAll('span:not([style]):not([class])').forEach((el) => el.replaceWith(...Array.from(el.childNodes)))

  return root.innerHTML
}

/** Есть ли в документе текст. */
export function docIsBlank(html: string): boolean {
  const div = document.createElement('div')
  div.innerHTML = cleanDocHtml(html)
  return !(div.textContent ?? '').replace(/ /g, ' ').trim() && !div.querySelector('hr')
}

export function docText(html: string): string {
  const div = document.createElement('div')
  div.innerHTML = cleanDocHtml(html)
  div.querySelectorAll('p, h1, h2, h3, li, br, hr').forEach((el) => {
    el.append(el.tagName === 'LI' ? '\n' : el.tagName === 'BR' ? '\n' : '\n\n')
    if (el.tagName === 'LI') el.prepend(el.classList.contains('checked') ? '[x] ' : '• ')
  })
  return (div.textContent ?? '')
    .replace(/ /g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function downloadFile(name: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Отдельный HTML-файл со стилями документа (открывается и в Word). */
export function standaloneHtml(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>${escapeText(title)}</title>
<style>
body{font:11pt/1.55 Inter,Arial,sans-serif;color:#111318;max-width:16.5cm;margin:2.5cm auto;padding:0 1cm}
p{margin:0 0 6pt}h1,h2,h3{font-weight:600;margin:0}
h1{font-size:17pt;margin:18pt 0 6pt}h2{font-size:14pt;margin:14pt 0 4pt}h3{font-size:12pt;color:#3c3f4a;margin:12pt 0 4pt}
ul,ol{margin:0;padding-left:1.5em}ul.checklist{list-style:none;padding-left:.4em}
ul.checklist li::before{content:'☐ '}ul.checklist li.checked::before{content:'☑ '}ul.checklist li.checked{text-decoration:line-through;color:#666}
a{color:#4646b8}hr{border:0;border-top:1px solid #aaa;margin:8pt 0}
</style></head><body>${cleanDocHtml(body)}</body></html>`
}
