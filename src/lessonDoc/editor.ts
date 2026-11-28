import DOMPurify from 'dompurify'

/*
 * Команды редактора документа урока (contentEditable + document.execCommand).
 * execCommand устарел, но во всех браузерах работает и даёт родную историю отмены (Ctrl+Z).
 */

/** Стили абзаца, как в меню Google Docs. */
export const BLOCK_STYLES = [
  { id: 'p', label: 'Обычный текст', tag: 'p', cls: '', keys: 'Ctrl+Alt+0' },
  { id: 'title', label: 'Название', tag: 'h1', cls: 'ds-title', keys: '' },
  { id: 'subtitle', label: 'Подзаголовок', tag: 'p', cls: 'ds-subtitle', keys: '' },
  { id: 'h1', label: 'Заголовок 1', tag: 'h1', cls: '', keys: 'Ctrl+Alt+1' },
  { id: 'h2', label: 'Заголовок 2', tag: 'h2', cls: '', keys: 'Ctrl+Alt+2' },
  { id: 'h3', label: 'Заголовок 3', tag: 'h3', cls: '', keys: 'Ctrl+Alt+3' },
] as const

export type BlockStyleId = (typeof BLOCK_STYLES)[number]['id']

export const FONTS = [
  'Arial',
  'Inter',
  'Roboto',
  'Georgia',
  'Times New Roman',
  'Verdana',
  'Trebuchet MS',
  'Comic Sans MS',
  'Courier New',
]

export const DEFAULT_FONT = 'Arial'
export const DEFAULT_SIZE = 11
export const FONT_SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96]
export const LINE_SPACINGS = [
  { value: '1', label: 'Одинарный' },
  { value: '1.15', label: '1,15' },
  { value: '1.5', label: '1,5' },
  { value: '2', label: 'Двойной' },
]
export const ZOOMS = [50, 75, 90, 100, 125, 150, 200]

/** Палитра Google Docs: серые, яркие и шесть оттенков от светлого к тёмному. */
export const PALETTE = [
  ['#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#d9d9d9', '#efefef', '#f3f3f3', '#ffffff'],
  ['#980000', '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#4a86e8', '#0000ff', '#9900ff', '#ff00ff'],
  ['#e6b8af', '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#c9daf8', '#cfe2f3', '#d9d2e9', '#ead1dc'],
  ['#dd7e6b', '#ea9999', '#f9cb9c', '#ffe599', '#b6d7a8', '#a2c4c9', '#a4c2f4', '#9fc5e8', '#b4a7d6', '#d5a6bd'],
  ['#cc4125', '#e06666', '#f6b26b', '#ffd966', '#93c47d', '#76a5af', '#6d9eeb', '#6fa8dc', '#8e7cc3', '#c27ba0'],
  ['#a61c00', '#cc0000', '#e69138', '#f1c232', '#6aa84f', '#45818e', '#3c78d8', '#3d85c6', '#674ea7', '#a64d79'],
  ['#85200c', '#990000', '#b45f06', '#bf9000', '#38761d', '#134f5c', '#1155cc', '#0b5394', '#351c75', '#741b47'],
  ['#5b0f00', '#660000', '#783f04', '#7f6000', '#274e13', '#0c343d', '#1c4587', '#073763', '#20124d', '#4c1130'],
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
    if (style.cls) el.classList.add(style.cls)
    if (!el.className) el.removeAttribute('class')
  }
}

export function blockStyleOf(el: HTMLElement | null): BlockStyleId {
  const block = el?.closest('h1, h2, h3, h4, p')
  if (!block) return 'p'
  if (block.classList.contains('ds-title')) return 'title'
  if (block.classList.contains('ds-subtitle')) return 'subtitle'
  const tag = block.tagName.toLowerCase()
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') return tag
  if (tag === 'h4') return 'h3'
  return 'p'
}

export function setFontName(font: string) {
  execCss('fontName', font)
}

export function setColor(color: string) {
  execCss('foreColor', color)
}

export function setHighlight(color: string | null) {
  execCss('hiliteColor', color ?? 'transparent')
}

/**
 * Размер шрифта в пунктах. execCommand знает только размеры 1–7, поэтому ставим «7» и
 * заменяем получившиеся <font size="7"> на span с нужным размером.
 */
export function setFontSize(root: HTMLElement, pt: number) {
  exec('styleWithCSS', 'false')
  exec('fontSize', '7')
  const fonts = Array.from(root.querySelectorAll('font[size="7"]'))
  let last: HTMLSpanElement | null = null
  const first: HTMLSpanElement[] = []
  for (const font of fonts) {
    const span = document.createElement('span')
    span.style.fontSize = `${pt}pt`
    for (const a of ['face', 'color']) {
      const v = font.getAttribute(a)
      if (v && a === 'face') span.style.fontFamily = v
      if (v && a === 'color') span.style.color = v
    }
    while (font.firstChild) span.appendChild(font.firstChild)
    span.querySelectorAll<HTMLElement>('[style]').forEach((el) => {
      el.style.removeProperty('font-size')
      if (!el.getAttribute('style')) el.removeAttribute('style')
    })
    font.replaceWith(span)
    if (!first.length) first.push(span)
    last = span
  }
  // Возвращаем выделение на изменённый текст, чтобы можно было жать «+» дальше.
  if (first[0] && last) {
    const r = document.createRange()
    r.setStart(first[0], 0)
    r.setEnd(last, last.childNodes.length)
    restoreRange(r)
  }
}

export function setAlign(align: 'left' | 'center' | 'right' | 'justify') {
  const cmd = { left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', justify: 'justifyFull' }[align]
  exec(cmd)
}

export function setLineSpacing(root: HTMLElement, value: string) {
  for (const el of selectedBlocks(root)) el.style.lineHeight = value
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
  sup: boolean
  sub: boolean
  block: BlockStyleId
  font: string
  size: number
  align: 'left' | 'center' | 'right' | 'justify'
  list: ListKind | null
  lineHeight: string
  /** Цвет текста и выделения под курсором (#rrggbb; выделения нет — '') */
  color: string
  highlight: string
}

export const EMPTY_FORMAT: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  sup: false,
  sub: false,
  block: 'p',
  font: DEFAULT_FONT,
  size: DEFAULT_SIZE,
  align: 'left',
  list: null,
  lineHeight: '1.15',
  color: '#000000',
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
  const family = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
  const font = FONTS.find((f) => f.toLowerCase() === family.toLowerCase()) ?? family
  const align =
    bcs.textAlign === 'center' || bcs.textAlign === 'right' || bcs.textAlign === 'justify' ? bcs.textAlign : 'left'
  const lh = block?.style.lineHeight || '1.15'
  return {
    bold: state('bold'),
    italic: state('italic'),
    underline: state('underline'),
    strike: state('strikeThrough'),
    sup: state('superscript'),
    sub: state('subscript'),
    block: blockStyleOf(el),
    font,
    size: Math.round((parseFloat(cs.fontSize) || 14.67) * 0.75 * 2) / 2,
    align,
    list: listOf(el),
    lineHeight: lh,
    color: toHex(cs.color) || '#000000',
    highlight: highlightOf(el, root),
  }
}

function toHex(css: string): string {
  const m = css.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/)
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return ''
  return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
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
  'font-size',
  'font-family',
  'text-align',
  'line-height',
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

/** Сколько слов и знаков — «Инструменты → Статистика». */
export function docStats(html: string) {
  const text = docText(html).replace(/^\[x\] |^• /gm, '')
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
  return { words, chars: text.replace(/\n/g, '').length, charsNoSpaces: text.replace(/\s/g, '').length }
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
body{font:11pt/1.15 Arial,sans-serif;color:#000;max-width:16.5cm;margin:2.5cm auto;padding:0 1cm}
p{margin:0}h1,h2,h3{font-weight:400;margin:0}
h1{font-size:20pt;margin:20pt 0 6pt}h2{font-size:16pt;margin:18pt 0 6pt}h3{font-size:14pt;color:#434343;margin:16pt 0 4pt}
h1.ds-title{font-size:26pt;margin:0 0 3pt}p.ds-subtitle{font-size:15pt;color:#666;margin:0 0 16pt}
ul,ol{margin:0;padding-left:1.5em}ul.checklist{list-style:none;padding-left:.4em}
ul.checklist li::before{content:'☐ '}ul.checklist li.checked::before{content:'☑ '}ul.checklist li.checked{text-decoration:line-through;color:#666}
a{color:#1155cc}hr{border:0;border-top:1px solid #aaa;margin:8pt 0}
</style></head><body>${cleanDocHtml(body)}</body></html>`
}
