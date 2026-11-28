import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Calendar,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  CloudAlert,
  CloudCheck,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Keyboard,
  Library,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  Minus,
  NotebookPen,
  PaintRoller,
  Pencil,
  Plus,
  Printer,
  Redo2,
  RemoveFormatting,
  Scissors,
  SeparatorHorizontal,
  Strikethrough,
  Subscript,
  Superscript,
  TextSelect,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { initials, useQuickStart } from '../quickStart'
import { formatDate, today } from '../dates'
import { newId } from '../db'
import { SKILLS } from '../sat'
import type { Lesson, Material } from '../types'
import { useStore } from '../useStore'
import {
  BLOCK_STYLES,
  DEFAULT_FONT,
  DEFAULT_SIZE,
  EMPTY_FORMAT,
  FONTS,
  FONT_SIZES,
  LINE_SPACINGS,
  PALETTE,
  ZOOMS,
  cleanDocHtml,
  docIsBlank,
  docStats,
  docText,
  downloadFile,
  ensureParagraph,
  exec,
  indent,
  insertLink,
  linkAt,
  normalizeUrl,
  readFormat,
  restoreRange,
  selectionIn,
  setAlign,
  setBlockStyle,
  setColor,
  setFontName,
  setFontSize,
  setHighlight,
  setLineSpacing,
  standaloneHtml,
  toggleList,
  type BlockStyleId,
  type FormatState,
} from './editor'
import { DropButton, MenuBar, MenuList, Tb, type MenuItem } from './Menus'
import { keepFocus, useDismiss } from './popup'
import './lessonDoc.css'

const SAVE_DELAY = 800
const PREFS_KEY = 'verbal-crm:lesson-doc'

interface Prefs {
  zoom: number
  ruler: boolean
  outline: boolean
}

function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>
    return {
      zoom: ZOOMS.includes(v.zoom ?? 0) ? (v.zoom as number) : 100,
      ruler: v.ruler ?? true,
      outline: v.outline ?? window.innerWidth >= 1280,
    }
  } catch {
    return { zoom: 100, ruler: true, outline: false }
  }
}

/** Документ урока: страница «как Google Docs» поверх записи урока в журнале. */
export function LessonDoc() {
  const { id } = useParams()
  const { db } = useStore()
  const lesson = db.lessons.find((l) => l.id === id)

  if (!lesson) {
    return (
      <div className="gd-missing">
        <p>Урок не найден — возможно, его удалили.</p>
        <Link className="btn" to="/">
          На обзор
        </Link>
      </div>
    )
  }
  return <DocEditor key={lesson.id} lesson={lesson} />
}

interface Heading {
  level: number
  text: string
  index: number
}

type Dialog = null | 'link' | 'stats' | 'keys'

function DocEditor({ lesson }: { lesson: Lesson }) {
  const { db, dispatch, sync } = useStore()
  const navigate = useNavigate()
  const { openQuickStart } = useQuickStart()
  const student = db.students.find((s) => s.id === lesson.studentId)

  const editorRef = useRef<HTMLDivElement>(null)
  const initialBody = useRef(lesson.body ?? '')
  const rangeRef = useRef<Range | null>(null)
  const metaRef = useRef<Lesson>(lesson)
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  const [meta, setMeta] = useState<Lesson>(lesson)
  const [unsaved, setUnsaved] = useState(false)
  const [fmt, setFmt] = useState<FormatState>(EMPTY_FORMAT)
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const [compact, setCompact] = useState(false)
  const [details, setDetails] = useState(false)
  const [headings, setHeadings] = useState<Heading[]>([])
  const [empty, setEmpty] = useState(!lesson.body)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [statsHtml, setStatsHtml] = useState('')
  const [linkEdit, setLinkEdit] = useState<{ href: string; text: string; existing: boolean; library: boolean }>({
    href: '',
    text: '',
    existing: false,
    library: false,
  })
  const [bubble, setBubble] = useState<{ href: string; x: number; y: number } | null>(null)
  const painter = useRef<FormatState | null>(null)
  const [painting, setPainting] = useState(false)

  const updatePrefs = (patch: Partial<Prefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch }
      localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      return next
    })

  // --- Сохранение: через 0,8 с после последней правки (и сразу при уходе со страницы) ---

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    setUnsaved(false)
    const el = editorRef.current
    const raw = el ? el.innerHTML : (metaRef.current.body ?? '')
    const m = metaRef.current
    dispatch({
      type: 'lesson/upsert',
      lesson: { ...m, title: (m.title ?? '').trim(), body: docIsBlank(raw) ? '' : cleanDocHtml(raw) },
    })
  }, [dispatch])

  const touch = useCallback(() => {
    dirty.current = true
    setUnsaved(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, SAVE_DELAY)
  }, [flush])

  const updateMeta = (patch: Partial<Lesson>) => {
    metaRef.current = { ...metaRef.current, ...patch }
    setMeta(metaRef.current)
    touch()
  }

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return
      flush()
      e.preventDefault()
    }
    const onHide = () => document.visibilityState === 'hidden' && flush()
    window.addEventListener('beforeunload', onLeave)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('beforeunload', onLeave)
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [flush])

  // --- Документ ---

  const scanDoc = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const list: Heading[] = []
    el.querySelectorAll('h1, h2, h3').forEach((h, index) => {
      const text = (h.textContent ?? '').trim()
      if (text) list.push({ level: h.classList.contains('ds-title') ? 0 : Number(h.tagName[1]), text, index })
    })
    setHeadings(list)
    setEmpty(!(el.textContent ?? '').trim() && !el.querySelector('hr, li'))
  }, [])

  useLayoutEffect(() => {
    const el = editorRef.current
    // Текст кладём в элемент один раз: повторный запуск эффекта (StrictMode, горячая перезагрузка)
    // не должен затирать то, что уже написано.
    if (!el || el.dataset.loaded) return
    el.dataset.loaded = '1'
    el.innerHTML = cleanDocHtml(initialBody.current)
    ensureParagraph(el)
    exec('defaultParagraphSeparator', 'p')
    scanDoc()
    if (!initialBody.current) {
      el.focus()
      restoreRange(caretAtStart(el))
    }
    // Только при открытии: дальше документ живёт в DOM, а в базу уходит при сохранении.
  }, [scanDoc])

  const refresh = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const r = selectionIn(el)
    if (!r) return
    rangeRef.current = r.cloneRange()
    setFmt(readFormat(el))
    const a = linkAt(el)
    if (a) {
      const box = a.getBoundingClientRect()
      setBubble({ href: a.getAttribute('href') ?? '', x: box.left, y: box.bottom + 6 })
    } else setBubble(null)
  }, [])

  // Панели и масштаб сдвигают лист — подсказка ссылки должна ехать вместе с текстом.
  useEffect(() => {
    const id = requestAnimationFrame(refresh)
    return () => cancelAnimationFrame(id)
  }, [refresh, details, prefs, compact])

  useEffect(() => {
    document.addEventListener('selectionchange', refresh)
    return () => document.removeEventListener('selectionchange', refresh)
  }, [refresh])

  const changed = () => {
    touch()
    scanDoc()
  }

  /** Выполнить команду над выделением в документе (вернуть фокус и выделение, если ушли). */
  const run = (fn: (el: HTMLDivElement) => void) => {
    const el = editorRef.current
    if (!el) return
    if (!selectionIn(el)) {
      el.focus()
      restoreRange(rangeRef.current)
    }
    fn(el)
    changed()
    refresh()
  }

  const toggle = (cmd: string) => run(() => exec(cmd))
  const setStyle = (id: BlockStyleId) => run((el) => setBlockStyle(el, id))
  const sizeTo = (pt: number) => run((el) => setFontSize(el, Math.min(400, Math.max(1, pt))))
  const list = (kind: 'ul' | 'ol' | 'check') => run((el) => toggleList(el, kind))
  const clearFormat = () =>
    run((el) => {
      exec('removeFormat')
      exec('unlink')
      setBlockStyle(el, 'p')
    })

  const startPainter = () => {
    if (painting) {
      painter.current = null
      setPainting(false)
      return
    }
    painter.current = fmt
    setPainting(true)
  }

  const applyPainter = () => {
    const f = painter.current
    const el = editorRef.current
    if (!f || !el) return
    const sel = document.getSelection()
    if (!sel || sel.isCollapsed || !selectionIn(el)) return
    painter.current = null
    setPainting(false)
    run((root) => {
      exec('removeFormat')
      if (f.bold) exec('bold')
      if (f.italic) exec('italic')
      if (f.underline) exec('underline')
      if (f.strike) exec('strikeThrough')
      if (f.font !== DEFAULT_FONT) setFontName(f.font)
      if (f.color && f.color !== '#000000') setColor(f.color)
      if (f.highlight) setHighlight(f.highlight)
      if (f.size !== DEFAULT_SIZE) setFontSize(root, f.size)
    })
  }

  const openLink = (library = false) => {
    const el = editorRef.current
    if (!el) return
    if (!selectionIn(el)) {
      el.focus()
      restoreRange(rangeRef.current)
    }
    const a = linkAt(el)
    if (a) {
      // Правим существующую ссылку: выделяем её целиком.
      const r = document.createRange()
      r.selectNodeContents(a)
      restoreRange(r)
    }
    const sel = document.getSelection()
    rangeRef.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : rangeRef.current
    setLinkEdit({
      href: a?.getAttribute('href') ?? '',
      text: a ? (a.textContent ?? '') : (sel?.toString() ?? ''),
      existing: !!a,
      library,
    })
    setBubble(null)
    setDialog('link')
  }

  const applyLink = (href: string, text: string) => {
    const url = normalizeUrl(href)
    if (!url) return
    const el = editorRef.current
    if (!el) return
    el.focus()
    insertLink(url, text, rangeRef.current)
    setDialog(null)
    changed()
    refresh()
  }

  const removeLink = () =>
    run((el) => {
      const a = linkAt(el)
      if (!a) return
      const r = document.createRange()
      r.selectNodeContents(a)
      restoreRange(r)
      exec('unlink')
    })

  const insertDate = () =>
    run(() =>
      exec('insertText', new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })),
    )

  const pasteFromMenu = async () => {
    try {
      const text = await navigator.clipboard.readText()
      run(() => exec('insertHTML', textToParagraphs(text)))
    } catch {
      alert('Браузер не разрешил вставку из меню. Нажмите Ctrl+V.')
    }
  }

  const openStats = () => {
    setStatsHtml(editorRef.current?.innerHTML ?? '')
    setDialog('stats')
  }

  const print = () => {
    flush()
    window.print()
  }

  const docTitle = () => (meta.title ?? '').trim() || defaultTitle(lesson, student?.name)

  const download = (kind: 'html' | 'doc' | 'txt') => {
    const body = editorRef.current?.innerHTML ?? ''
    const name =
      docTitle()
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim() || 'Урок'
    if (kind === 'txt') downloadFile(`${name}.txt`, 'text/plain;charset=utf-8', docText(body))
    else if (kind === 'doc') downloadFile(`${name}.doc`, 'application/msword', standaloneHtml(docTitle(), body))
    else downloadFile(`${name}.html`, 'text/html;charset=utf-8', standaloneHtml(docTitle(), body))
  }

  const copyForStudent = () => {
    flush()
    openQuickStart({
      title: 'Копия для другого ученика',
      hint: 'Появится урок на сегодня у выбранного ученика с этим же документом.',
      onPick: (studentId) => {
        const raw = editorRef.current?.innerHTML ?? ''
        const copy: Lesson = {
          id: newId(),
          studentId,
          date: today(),
          durationMin: meta.durationMin,
          topics: meta.topics,
          homework: '',
          notes: '',
          paid: false,
          title: (meta.title ?? '').trim(),
          body: docIsBlank(raw) ? '' : cleanDocHtml(raw),
        }
        dispatch({ type: 'lesson/upsert', lesson: copy })
        navigate(`/lessons/${copy.id}`)
      },
    })
  }

  const deleteLesson = () => {
    if (!confirm('Удалить урок вместе с документом? Это нельзя отменить.')) return
    window.clearTimeout(timer.current)
    dirty.current = false
    dispatch({ type: 'lesson/delete', id: lesson.id })
    navigate(student ? `/students/${student.id}` : '/')
  }

  // --- Клавиши ---

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.shiftKey && !e.altKey && e.code === 'KeyP') {
        e.preventDefault()
        print()
      } else if (mod && !e.shiftKey && e.code === 'KeyS') {
        e.preventDefault()
        flush()
      } else if (mod && e.shiftKey && e.code === 'KeyF') {
        e.preventDefault()
        setCompact((c) => !c)
      } else if (mod && e.code === 'Slash') {
        e.preventDefault()
        setDialog('keys')
      } else if (mod && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault()
        openStats()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey
    const code = e.code
    const handled = (fn: () => void) => {
      e.preventDefault()
      fn()
    }
    if (mod && e.altKey && /^Digit[0-3]$/.test(code)) {
      const id = (['p', 'h1', 'h2', 'h3'] as const)[Number(code.slice(5))]
      return handled(() => setStyle(id))
    }
    if (mod && e.shiftKey && code === 'Digit7') return handled(() => list('ol'))
    if (mod && e.shiftKey && code === 'Digit8') return handled(() => list('ul'))
    if (mod && e.shiftKey && code === 'Digit9') return handled(() => list('check'))
    if (mod && e.shiftKey && code === 'KeyL') return handled(() => run(() => setAlign('left')))
    if (mod && e.shiftKey && code === 'KeyE') return handled(() => run(() => setAlign('center')))
    if (mod && e.shiftKey && code === 'KeyR') return handled(() => run(() => setAlign('right')))
    if (mod && e.shiftKey && code === 'KeyJ') return handled(() => run(() => setAlign('justify')))
    if (mod && e.shiftKey && code === 'Period') return handled(() => sizeTo(fmt.size + 1))
    if (mod && e.shiftKey && code === 'Comma') return handled(() => sizeTo(fmt.size - 1))
    if (mod && !e.shiftKey && code === 'Period') return handled(() => toggle('superscript'))
    if (mod && !e.shiftKey && code === 'Comma') return handled(() => toggle('subscript'))
    if (mod && code === 'Backslash') return handled(clearFormat)
    if (mod && code === 'KeyK') return handled(() => openLink())
    if (e.altKey && e.shiftKey && code === 'Digit5') return handled(() => toggle('strikeThrough'))
    if (code === 'Tab' && !mod) {
      const inList = !!fmt.list
      if (inList || e.shiftKey) return handled(() => run((el) => indent(el, e.shiftKey ? -1 : 1)))
      return handled(() => run(() => exec('insertText', '\t')))
    }
  }

  const onInput = (e: FormEvent<HTMLDivElement>) => {
    const el = editorRef.current
    if (!el) return
    ensureParagraph(el)
    // Новый пункт чек-листа после Enter не должен наследовать галочку.
    if ((e.nativeEvent as InputEvent).inputType === 'insertParagraph') {
      const li = elementOfSelection()?.closest('li.checked')
      if (li && !(li.textContent ?? '').trim()) li.classList.remove('checked')
    }
    changed()
  }

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const html = e.clipboardData.getData('text/html')
    const text = e.clipboardData.getData('text/plain')
    exec('insertHTML', html ? cleanDocHtml(html) : textToParagraphs(text))
    changed()
  }

  const onMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    const li = (e.target as HTMLElement).closest('ul.checklist > li')
    if (li && e.clientX - li.getBoundingClientRect().left < 22) {
      e.preventDefault()
      li.classList.toggle('checked')
      changed()
    }
  }

  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    if (a && (e.ctrlKey || e.metaKey)) window.open(a.href, '_blank', 'noopener')
  }

  const scrollToHeading = (index: number) => {
    const h = editorRef.current?.querySelectorAll('h1, h2, h3')[index]
    h?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // --- Меню ---

  const menus: { label: string; items: MenuItem[] }[] = [
    {
      label: 'Файл',
      items: [
        { label: 'Новый урок', icon: <FilePlus2 size={16} />, onSelect: () => openQuickStart() },
        { label: 'Копия для другого ученика', icon: <Copy size={16} />, onSelect: copyForStudent },
        'sep',
        {
          label: 'Скачать',
          icon: <Download size={16} />,
          sub: [
            { label: 'Документ Word (.doc)', onSelect: () => download('doc') },
            { label: 'Веб-страница (.html)', onSelect: () => download('html') },
            { label: 'Обычный текст (.txt)', onSelect: () => download('txt') },
          ],
        },
        { label: 'Детали урока', icon: <NotebookPen size={16} />, onSelect: () => setDetails(true) },
        'sep',
        { label: 'Печать', icon: <Printer size={16} />, keys: 'Ctrl+P', onSelect: print },
        'sep',
        { label: 'Удалить урок', icon: <Trash2 size={16} />, danger: true, onSelect: deleteLesson },
      ],
    },
    {
      label: 'Правка',
      items: [
        { label: 'Отменить', icon: <Undo2 size={16} />, keys: 'Ctrl+Z', onSelect: () => toggle('undo') },
        { label: 'Повторить', icon: <Redo2 size={16} />, keys: 'Ctrl+Y', onSelect: () => toggle('redo') },
        'sep',
        { label: 'Вырезать', icon: <Scissors size={16} />, keys: 'Ctrl+X', onSelect: () => toggle('cut') },
        { label: 'Копировать', icon: <Copy size={16} />, keys: 'Ctrl+C', onSelect: () => toggle('copy') },
        { label: 'Вставить', icon: <ClipboardPaste size={16} />, keys: 'Ctrl+V', onSelect: () => void pasteFromMenu() },
        'sep',
        { label: 'Выбрать все', icon: <TextSelect size={16} />, keys: 'Ctrl+A', onSelect: () => toggle('selectAll') },
        { label: 'Удалить', icon: <Trash2 size={16} />, onSelect: () => toggle('delete') },
      ],
    },
    {
      label: 'Вид',
      items: [
        { label: 'Показать линейку', checked: prefs.ruler, onSelect: () => updatePrefs({ ruler: !prefs.ruler }) },
        {
          label: 'Структура документа',
          checked: prefs.outline,
          onSelect: () => updatePrefs({ outline: !prefs.outline }),
        },
        { label: 'Детали урока', checked: details, onSelect: () => setDetails(!details) },
        'sep',
        {
          label: compact ? 'Показать меню' : 'Скрыть меню',
          keys: 'Ctrl+Shift+F',
          onSelect: () => setCompact(!compact),
        },
        {
          label: 'Масштаб',
          sub: ZOOMS.map((z) => ({
            label: `${z}%`,
            checked: prefs.zoom === z,
            onSelect: () => updatePrefs({ zoom: z }),
          })),
        },
      ],
    },
    {
      label: 'Вставка',
      items: [
        { label: 'Ссылка', icon: <LinkIcon size={16} />, keys: 'Ctrl+K', onSelect: () => openLink() },
        { label: 'Материал из библиотеки', icon: <Library size={16} />, onSelect: () => openLink(true) },
        'sep',
        {
          label: 'Горизонтальная линия',
          icon: <SeparatorHorizontal size={16} />,
          onSelect: () => run(() => exec('insertHorizontalRule')),
        },
        { label: 'Дата', icon: <Calendar size={16} />, onSelect: insertDate },
        { label: 'Чек-лист', icon: <ListChecks size={16} />, keys: 'Ctrl+Shift+9', onSelect: () => list('check') },
      ],
    },
    {
      label: 'Формат',
      items: [
        {
          label: 'Текст',
          icon: <Bold size={16} />,
          sub: [
            { label: 'Полужирный', icon: <Bold size={16} />, keys: 'Ctrl+B', onSelect: () => toggle('bold') },
            { label: 'Курсив', icon: <Italic size={16} />, keys: 'Ctrl+I', onSelect: () => toggle('italic') },
            {
              label: 'Подчеркнутый',
              icon: <Underline size={16} />,
              keys: 'Ctrl+U',
              onSelect: () => toggle('underline'),
            },
            {
              label: 'Зачеркнутый',
              icon: <Strikethrough size={16} />,
              keys: 'Alt+Shift+5',
              onSelect: () => toggle('strikeThrough'),
            },
            {
              label: 'Надстрочный',
              icon: <Superscript size={16} />,
              keys: 'Ctrl+.',
              onSelect: () => toggle('superscript'),
            },
            {
              label: 'Подстрочный',
              icon: <Subscript size={16} />,
              keys: 'Ctrl+,',
              onSelect: () => toggle('subscript'),
            },
            'sep',
            { label: 'Увеличить шрифт', keys: 'Ctrl+Shift+.', onSelect: () => sizeTo(fmt.size + 1) },
            { label: 'Уменьшить шрифт', keys: 'Ctrl+Shift+,', onSelect: () => sizeTo(fmt.size - 1) },
          ],
        },
        {
          label: 'Стили абзацев',
          icon: <ListTree size={16} />,
          sub: BLOCK_STYLES.map((s) => ({
            label: s.label,
            keys: s.keys,
            checked: fmt.block === s.id,
            onSelect: () => setStyle(s.id),
          })),
        },
        {
          label: 'Выравнивание и отступы',
          icon: <AlignLeft size={16} />,
          sub: [
            {
              label: 'По левому краю',
              icon: <AlignLeft size={16} />,
              keys: 'Ctrl+Shift+L',
              onSelect: () => run(() => setAlign('left')),
            },
            {
              label: 'По центру',
              icon: <AlignCenter size={16} />,
              keys: 'Ctrl+Shift+E',
              onSelect: () => run(() => setAlign('center')),
            },
            {
              label: 'По правому краю',
              icon: <AlignRight size={16} />,
              keys: 'Ctrl+Shift+R',
              onSelect: () => run(() => setAlign('right')),
            },
            {
              label: 'По ширине',
              icon: <AlignJustify size={16} />,
              keys: 'Ctrl+Shift+J',
              onSelect: () => run(() => setAlign('justify')),
            },
            'sep',
            {
              label: 'Увеличить отступ',
              icon: <IndentIncrease size={16} />,
              keys: 'Tab',
              onSelect: () => run((el) => indent(el, 1)),
            },
            {
              label: 'Уменьшить отступ',
              icon: <IndentDecrease size={16} />,
              keys: 'Shift+Tab',
              onSelect: () => run((el) => indent(el, -1)),
            },
          ],
        },
        {
          label: 'Междустрочный интервал',
          sub: LINE_SPACINGS.map((s) => ({
            label: s.label,
            checked: fmt.lineHeight === s.value,
            onSelect: () => run((el) => setLineSpacing(el, s.value)),
          })),
        },
        {
          label: 'Маркеры и нумерация',
          icon: <List size={16} />,
          sub: [
            {
              label: 'Маркированный список',
              icon: <List size={16} />,
              keys: 'Ctrl+Shift+8',
              onSelect: () => list('ul'),
            },
            {
              label: 'Нумерованный список',
              icon: <ListOrdered size={16} />,
              keys: 'Ctrl+Shift+7',
              onSelect: () => list('ol'),
            },
            { label: 'Чек-лист', icon: <ListChecks size={16} />, keys: 'Ctrl+Shift+9', onSelect: () => list('check') },
          ],
        },
        'sep',
        {
          label: 'Очистить форматирование',
          icon: <RemoveFormatting size={16} />,
          keys: 'Ctrl+\\',
          onSelect: clearFormat,
        },
      ],
    },
    {
      label: 'Инструменты',
      items: [{ label: 'Статистика', keys: 'Ctrl+Shift+C', onSelect: () => openStats() }],
    },
    {
      label: 'Справка',
      items: [
        { label: 'Быстрые клавиши', icon: <Keyboard size={16} />, keys: 'Ctrl+/', onSelect: () => setDialog('keys') },
      ],
    },
  ]

  const saving = unsaved || sync.saving
  const saveLabel = sync.error ? 'Не удалось сохранить' : saving ? 'Сохранение…' : 'Все изменения сохранены'
  const styleLabel = BLOCK_STYLES.find((s) => s.id === fmt.block)?.label ?? 'Обычный текст'
  const alignIcon = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[fmt.align]
  const AlignIcon = alignIcon

  return (
    <div className={`gd ${compact ? 'is-compact' : ''} ${painting ? 'is-painting' : ''}`}>
      <header className="gd-head">
        {!compact && (
          <div className="gd-titlebar">
            <Link
              className="gd-logo"
              to={student ? `/students/${student.id}` : '/'}
              title={student ? `К ученику: ${student.name}` : 'На обзор'}
              onClick={flush}
            >
              <FileText size={22} strokeWidth={1.75} aria-hidden="true" />
            </Link>
            <div className="gd-titlecol">
              <div className="gd-titlerow">
                <TitleInput
                  value={meta.title ?? ''}
                  placeholder={defaultTitle(lesson, student?.name)}
                  onChange={(title) => updateMeta({ title })}
                  onDone={() => editorRef.current?.focus()}
                />
                <span
                  className={`gd-save ${sync.error ? 'is-error' : ''}`}
                  title={sync.error ?? saveLabel}
                  aria-live="polite"
                >
                  {sync.error ? (
                    <CloudAlert size={18} aria-hidden="true" />
                  ) : saving ? (
                    <CloudUpload size={18} aria-hidden="true" />
                  ) : (
                    <CloudCheck size={18} aria-hidden="true" />
                  )}
                  <span className="gd-save-text">{saveLabel}</span>
                </span>
              </div>
              <MenuBar menus={menus} />
            </div>
            <div className="gd-headright">
              {student && (
                <span className="gd-lessonmeta">
                  {student.name} · {formatDate(meta.date)}
                </span>
              )}
              <button className={`gd-share ${details ? 'is-on' : ''}`} onClick={() => setDetails(!details)}>
                <NotebookPen size={18} aria-hidden="true" />
                <span>Детали урока</span>
              </button>
              {student && (
                <Link
                  className="gd-avatar"
                  to={`/students/${student.id}`}
                  title={`Карточка ученика: ${student.name}`}
                  onClick={flush}
                >
                  {initials(student.name)}
                </Link>
              )}
            </div>
          </div>
        )}

        <div className="gd-toolbar" role="toolbar" aria-label="Форматирование" onMouseDown={keepFocus}>
          <Tb label="Отменить" keys="Ctrl+Z" onClick={() => toggle('undo')}>
            <Undo2 size={18} />
          </Tb>
          <Tb label="Повторить" keys="Ctrl+Y" onClick={() => toggle('redo')}>
            <Redo2 size={18} />
          </Tb>
          <Tb label="Печать" keys="Ctrl+P" onClick={print}>
            <Printer size={18} />
          </Tb>
          <Tb label="Копировать форматирование" on={painting} onClick={startPainter}>
            <PaintRoller size={18} />
          </Tb>
          <DropButton label="Масштаб" className="gd-tb-wide" button={<Select text={`${prefs.zoom}%`} />}>
            {(close) => (
              <MenuList
                items={ZOOMS.map((z) => ({
                  label: `${z}%`,
                  checked: prefs.zoom === z,
                  onSelect: () => updatePrefs({ zoom: z }),
                }))}
                onDone={close}
              />
            )}
          </DropButton>
          <span className="gd-sep" />
          <DropButton label="Стили" className="gd-tb-wide gd-tb-style" button={<Select text={styleLabel} />}>
            {(close) => (
              <div className="gd-menu gd-styles" role="menu">
                {BLOCK_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={fmt.block === s.id}
                    className={fmt.block === s.id ? 'is-checked' : undefined}
                    onClick={() => {
                      close()
                      setStyle(s.id)
                    }}
                  >
                    <span className={`gd-style-sample gd-sample-${s.id}`}>{s.label}</span>
                  </button>
                ))}
              </div>
            )}
          </DropButton>
          <span className="gd-sep" />
          <DropButton label="Шрифт" className="gd-tb-wide gd-tb-font" button={<Select text={fmt.font} />}>
            {(close) => (
              <div className="gd-menu" role="menu">
                {FONTS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    className="gd-menu-plain"
                    style={{ fontFamily: f }}
                    onClick={() => {
                      close()
                      run(() => setFontName(f))
                    }}
                  >
                    <span className="gd-menu-icon">{fmt.font === f && <CheckMark />}</span>
                    {f}
                  </button>
                ))}
              </div>
            )}
          </DropButton>
          <span className="gd-sep" />
          <Tb label="Уменьшить размер шрифта" keys="Ctrl+Shift+," onClick={() => sizeTo(fmt.size - 1)}>
            <Minus size={16} />
          </Tb>
          <SizeInput size={fmt.size} onApply={sizeTo} />
          <Tb label="Увеличить размер шрифта" keys="Ctrl+Shift+." onClick={() => sizeTo(fmt.size + 1)}>
            <Plus size={16} />
          </Tb>
          <span className="gd-sep" />
          <Tb label="Полужирный" keys="Ctrl+B" on={fmt.bold} onClick={() => toggle('bold')}>
            <Bold size={18} />
          </Tb>
          <Tb label="Курсив" keys="Ctrl+I" on={fmt.italic} onClick={() => toggle('italic')}>
            <Italic size={18} />
          </Tb>
          <Tb label="Подчеркнутый" keys="Ctrl+U" on={fmt.underline} onClick={() => toggle('underline')}>
            <Underline size={18} />
          </Tb>
          <DropButton
            label="Цвет текста"
            button={
              <span className="gd-colorbtn">
                <Baseline size={18} />
                <i style={{ background: fmt.color || '#000' }} />
              </span>
            }
          >
            {(close) => (
              <Palette
                value={fmt.color}
                reset="По умолчанию"
                onPick={(c) => {
                  close()
                  run(() => setColor(c ?? '#000000'))
                }}
              />
            )}
          </DropButton>
          <DropButton
            label="Цвет выделения"
            button={
              <span className="gd-colorbtn">
                <Highlighter size={18} />
                <i style={{ background: fmt.highlight || 'transparent' }} />
              </span>
            }
          >
            {(close) => (
              <Palette
                value={fmt.highlight}
                reset="Нет"
                onPick={(c) => {
                  close()
                  run(() => setHighlight(c))
                }}
              />
            )}
          </DropButton>
          <span className="gd-sep" />
          <Tb label="Вставить ссылку" keys="Ctrl+K" onClick={() => openLink()}>
            <LinkIcon size={18} />
          </Tb>
          <Tb label="Материал из библиотеки" onClick={() => openLink(true)}>
            <Library size={18} />
          </Tb>
          <span className="gd-sep" />
          <DropButton
            label="Выравнивание"
            button={
              <>
                <AlignIcon size={18} />
                <ChevronDown size={14} />
              </>
            }
          >
            {(close) => (
              <div className="gd-iconrow">
                {(
                  [
                    ['left', AlignLeft, 'По левому краю'],
                    ['center', AlignCenter, 'По центру'],
                    ['right', AlignRight, 'По правому краю'],
                    ['justify', AlignJustify, 'По ширине'],
                  ] as const
                ).map(([a, Icon, label]) => (
                  <Tb
                    key={a}
                    label={label}
                    on={fmt.align === a}
                    onClick={() => {
                      close()
                      run(() => setAlign(a))
                    }}
                  >
                    <Icon size={18} />
                  </Tb>
                ))}
              </div>
            )}
          </DropButton>
          <DropButton label="Междустрочный интервал" button={<LineSpacingIcon />}>
            {(close) => (
              <MenuList
                items={LINE_SPACINGS.map((s) => ({
                  label: s.label,
                  checked: fmt.lineHeight === s.value,
                  onSelect: () => run((el) => setLineSpacing(el, s.value)),
                }))}
                onDone={close}
              />
            )}
          </DropButton>
          <Tb label="Чек-лист" keys="Ctrl+Shift+9" on={fmt.list === 'check'} onClick={() => list('check')}>
            <ListChecks size={18} />
          </Tb>
          <Tb label="Маркированный список" keys="Ctrl+Shift+8" on={fmt.list === 'ul'} onClick={() => list('ul')}>
            <List size={18} />
          </Tb>
          <Tb label="Нумерованный список" keys="Ctrl+Shift+7" on={fmt.list === 'ol'} onClick={() => list('ol')}>
            <ListOrdered size={18} />
          </Tb>
          <Tb label="Уменьшить отступ" keys="Shift+Tab" onClick={() => run((el) => indent(el, -1))}>
            <IndentDecrease size={18} />
          </Tb>
          <Tb label="Увеличить отступ" keys="Tab" onClick={() => run((el) => indent(el, 1))}>
            <IndentIncrease size={18} />
          </Tb>
          <Tb label="Очистить форматирование" keys="Ctrl+\" onClick={clearFormat}>
            <RemoveFormatting size={18} />
          </Tb>
          <span className="gd-toolbar-end">
            <Tb
              label={compact ? 'Показать меню' : 'Скрыть меню'}
              keys="Ctrl+Shift+F"
              onClick={() => setCompact(!compact)}
            >
              {compact ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
            </Tb>
          </span>
        </div>
      </header>

      <div className="gd-body">
        {prefs.outline && (
          <aside className="gd-outline" aria-label="Структура документа">
            <div className="gd-outline-head">
              <span>Структура документа</span>
              <button className="gd-tb" title="Скрыть" onClick={() => updatePrefs({ outline: false })}>
                <X size={16} />
              </button>
            </div>
            {headings.length === 0 ? (
              <p className="gd-outline-empty">Заголовки, которые вы добавите в документ, появятся здесь.</p>
            ) : (
              <ul>
                {headings.map((h) => (
                  <li key={h.index} style={{ paddingLeft: Math.max(0, h.level - 1) * 12 }}>
                    <button onClick={() => scrollToHeading(h.index)}>{h.text}</button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
        {!prefs.outline && (
          <button
            className="gd-outline-open"
            title="Структура документа"
            aria-label="Показать структуру документа"
            onClick={() => updatePrefs({ outline: true })}
          >
            <ListTree size={18} />
          </button>
        )}

        <div className="gd-canvas" onScroll={() => bubble && refresh()}>
          {prefs.ruler && <Ruler zoom={prefs.zoom} />}
          <div className="gd-zoom" style={{ zoom: prefs.zoom / 100 }}>
            <div className="gd-page">
              <div
                ref={editorRef}
                className={`gd-doc ${empty ? 'is-empty' : ''}`}
                contentEditable
                suppressContentEditableWarning
                spellCheck
                lang="ru"
                role="textbox"
                aria-multiline="true"
                aria-label="Документ урока"
                data-placeholder="План урока: цель, разминка, теория, практика, ДЗ…"
                onInput={onInput}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                onMouseDown={onMouseDown}
                onMouseUp={applyPainter}
                onClick={onClick}
                onBlur={flush}
              />
            </div>
          </div>
        </div>

        {details && (
          <LessonDetails
            lesson={meta}
            studentName={student?.name}
            onChange={updateMeta}
            onClose={() => setDetails(false)}
          />
        )}
      </div>

      {bubble && dialog === null && (
        <div className="gd-bubble" style={{ left: bubble.x, top: bubble.y }} onMouseDown={keepFocus}>
          <a href={bubble.href} target="_blank" rel="noopener noreferrer" className="gd-bubble-link">
            <ExternalLink size={15} aria-hidden="true" />
            <span>{bubble.href}</span>
          </a>
          <Tb label="Изменить ссылку" onClick={() => openLink()}>
            <Pencil size={16} />
          </Tb>
          <Tb label="Удалить ссылку" onClick={removeLink}>
            <Unlink size={16} />
          </Tb>
        </div>
      )}

      {dialog === 'link' && (
        <LinkDialog
          initial={linkEdit}
          materials={db.materials}
          onApply={applyLink}
          onClose={() => {
            setDialog(null)
            editorRef.current?.focus()
            restoreRange(rangeRef.current)
          }}
        />
      )}
      {dialog === 'stats' && (
        <Modal title="Статистика" onClose={() => setDialog(null)}>
          <Stats html={statsHtml} />
        </Modal>
      )}
      {dialog === 'keys' && (
        <Modal title="Быстрые клавиши" onClose={() => setDialog(null)} wide>
          <Shortcuts />
        </Modal>
      )}
    </div>
  )
}

function defaultTitle(lesson: Lesson, name?: string): string {
  return `Урок ${formatDate(lesson.date)}${name ? ` — ${name}` : ''}`
}

function caretAtStart(el: HTMLElement): Range {
  const r = document.createRange()
  r.setStart(el.firstElementChild ?? el, 0)
  r.collapse(true)
  return r
}

function elementOfSelection(): HTMLElement | null {
  const n = document.getSelection()?.anchorNode ?? null
  return n instanceof HTMLElement ? n : (n?.parentElement ?? null)
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function textToParagraphs(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length === 1) return escapeHtml(lines[0])
  return lines.map((l) => `<p>${escapeHtml(l) || '<br>'}</p>`).join('')
}

// --- Мелкие части интерфейса ---

function Select({ text }: { text: string }) {
  return (
    <>
      <span className="gd-select-text">{text}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </>
  )
}

function CheckMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  )
}

function LineSpacingIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M10 6h11M10 12h11M10 18h11M5 4v16M2.5 6.5 5 4l2.5 2.5M2.5 17.5 5 20l2.5-2.5" />
    </svg>
  )
}

function TitleInput(props: { value: string; placeholder: string; onChange: (v: string) => void; onDone: () => void }) {
  const [width, setWidth] = useState(0)
  const measure = useRef<HTMLSpanElement>(null)
  const text = props.value || props.placeholder
  useLayoutEffect(() => {
    setWidth(measure.current?.offsetWidth ?? 0)
  }, [text])
  return (
    <span className="gd-title-wrap">
      <span ref={measure} className="gd-title gd-title-measure" aria-hidden="true">
        {text}
      </span>
      <input
        className="gd-title"
        style={{ width: Math.max(60, width + 18) }}
        value={props.value}
        placeholder={props.placeholder}
        aria-label="Название документа"
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            props.onDone()
          }
        }}
        onFocus={(e) => e.target.select()}
      />
    </span>
  )
}

function SizeInput({ size, onApply }: { size: number; onApply: (pt: number) => void }) {
  // Пока поле не редактируют, в нём размер под курсором; null — не редактируют.
  const [text, setText] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const open = text !== null
  const close = useCallback(() => setText(null), [])
  useDismiss(ref, open, close)

  const apply = (pt: number) => {
    close()
    if (Number.isFinite(pt) && pt > 0) onApply(pt)
  }

  return (
    <div className="gd-drop" ref={ref}>
      <input
        className="gd-size"
        value={text ?? String(size)}
        inputMode="decimal"
        aria-label="Размер шрифта"
        title="Размер шрифта"
        onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))}
        onFocus={(e) => {
          setText(String(size))
          e.target.select()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            apply(Number((text ?? '').replace(',', '.')))
          }
          if (e.key === 'Escape') close()
        }}
      />
      {open && (
        <div className="gd-pop gd-sizes" onMouseDown={keepFocus}>
          {FONT_SIZES.map((s) => (
            <button key={s} type="button" className={s === size ? 'is-checked' : undefined} onClick={() => apply(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Palette({ value, reset, onPick }: { value: string; reset: string; onPick: (c: string | null) => void }) {
  return (
    <div className="gd-palette">
      <button type="button" className="gd-palette-reset" onClick={() => onPick(null)}>
        <span className="gd-swatch gd-swatch-none" aria-hidden="true" />
        {reset}
      </button>
      {PALETTE.map((row, i) => (
        <div key={i} className={`gd-palette-row ${i === 1 ? 'is-gap' : ''}`}>
          {row.map((c) => (
            <button
              key={c}
              type="button"
              className={`gd-swatch ${value === c ? 'is-on' : ''}`}
              style={{ background: c }}
              title={c}
              aria-label={c}
              onClick={() => onPick(c)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Линейка над страницей: деления через 0,25 см, цифры — сантиметры от поля. */
function Ruler({ zoom }: { zoom: number }) {
  const cm = 37.795
  const width = 794
  const margin = 96
  const ticks: ReactNode[] = []
  for (let k = -Math.floor(margin / (cm / 4)); margin + (k * cm) / 4 <= width; k++) {
    const x = margin + (k * cm) / 4
    if (x < 0) continue
    const major = k % 4 === 0
    const half = k % 2 === 0
    ticks.push(
      major && k !== 0 ? (
        <text key={k} x={x} y={13} textAnchor="middle">
          {Math.abs(k / 4)}
        </text>
      ) : (
        <line key={k} x1={x} x2={x} y1={half ? 7 : 9} y2={half ? 14 : 12} />
      ),
    )
  }
  return (
    <div className="gd-ruler" style={{ width: (width * zoom) / 100 }} aria-hidden="true">
      <svg viewBox={`0 0 ${width} 20`} width={(width * zoom) / 100} height={20} preserveAspectRatio="none">
        <rect x={0} y={2} width={margin} height={16} className="gd-ruler-margin" />
        <rect x={width - margin} y={2} width={margin} height={16} className="gd-ruler-margin" />
        {ticks}
        <path d={`M${margin - 5} 0h10l-5 6z`} className="gd-ruler-mark" />
        <rect x={margin - 5} y={0} width={10} height={2.5} className="gd-ruler-mark" />
        <path d={`M${width - margin - 5} 0h10l-5 6z`} className="gd-ruler-mark" />
      </svg>
    </div>
  )
}

function linkFor(m: Material): string | null {
  if (m.setId) return `#/sets/${m.setId}`
  if (m.kind === 'guide') return `#/materials/guides/${m.id}`
  return normalizeUrl(m.url)
}

function LinkDialog(props: {
  initial: { href: string; text: string; existing: boolean; library: boolean }
  materials: Material[]
  onApply: (href: string, text: string) => void
  onClose: () => void
}) {
  const { initial } = props
  const [text, setText] = useState(initial.text)
  const [href, setHref] = useState(initial.href)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, true, props.onClose)
  const askText = !initial.existing && !initial.text

  const found = useMemo(() => {
    const q = href.trim().toLowerCase()
    if (!initial.library && (q.length < 2 || normalizeUrl(href))) return []
    return props.materials
      .filter((m) => linkFor(m) && (!q || m.title.toLowerCase().includes(q)))
      .sort((a, b) => a.title.localeCompare(b.title, 'ru'))
      .slice(0, 8)
  }, [href, props.materials, initial.library])

  const valid = !!normalizeUrl(href)

  return (
    <div className="gd-modal-back">
      <div className="gd-linkbox" ref={ref} role="dialog" aria-label="Ссылка">
        {askText && (
          <label className="gd-field">
            <span>Текст</span>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Текст ссылки" />
          </label>
        )}
        <label className="gd-field">
          <span>Ссылка</span>
          <input
            autoFocus
            value={href}
            onChange={(e) => setHref(e.target.value)}
            placeholder={initial.library ? 'Название сета или методички' : 'Вставьте ссылку или найдите материал'}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (valid) props.onApply(href, text)
                else if (found[0]) props.onApply(linkFor(found[0]) ?? '', text || found[0].title)
              }
            }}
          />
        </label>
        {found.length > 0 && (
          <div className="gd-found">
            <div className="gd-found-head">Материалы</div>
            {found.map((m) => (
              <button key={m.id} type="button" onClick={() => props.onApply(linkFor(m) ?? '', text || m.title)}>
                <Library size={15} aria-hidden="true" />
                <span>{m.title}</span>
              </button>
            ))}
          </div>
        )}
        <div className="gd-linkbox-foot">
          <button type="button" className="gd-btn-text" onClick={props.onClose}>
            Отмена
          </button>
          <button type="button" className="gd-btn" disabled={!valid} onClick={() => props.onApply(href, text)}>
            Применить
          </button>
        </div>
      </div>
    </div>
  )
}

function Modal(props: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, true, props.onClose)
  return (
    <div className="gd-modal-back">
      <div className={`gd-modal ${props.wide ? 'is-wide' : ''}`} ref={ref} role="dialog" aria-label={props.title}>
        <div className="gd-modal-head">
          <h2>{props.title}</h2>
          <button className="gd-tb" onClick={props.onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        {props.children}
        <div className="gd-linkbox-foot">
          <button type="button" className="gd-btn" onClick={props.onClose}>
            ОК
          </button>
        </div>
      </div>
    </div>
  )
}

function Stats({ html }: { html: string }) {
  const s = docStats(html)
  return (
    <table className="gd-stats">
      <tbody>
        <tr>
          <td>Слова</td>
          <td>{s.words}</td>
        </tr>
        <tr>
          <td>Символы</td>
          <td>{s.chars}</td>
        </tr>
        <tr>
          <td>Символы без пробелов</td>
          <td>{s.charsNoSpaces}</td>
        </tr>
      </tbody>
    </table>
  )
}

const SHORTCUTS: [string, string][] = [
  ['Полужирный', 'Ctrl+B'],
  ['Курсив', 'Ctrl+I'],
  ['Подчеркнутый', 'Ctrl+U'],
  ['Зачеркнутый', 'Alt+Shift+5'],
  ['Надстрочный / подстрочный', 'Ctrl+. / Ctrl+,'],
  ['Размер шрифта больше / меньше', 'Ctrl+Shift+. / ,'],
  ['Обычный текст', 'Ctrl+Alt+0'],
  ['Заголовок 1–3', 'Ctrl+Alt+1…3'],
  ['Нумерованный список', 'Ctrl+Shift+7'],
  ['Маркированный список', 'Ctrl+Shift+8'],
  ['Чек-лист', 'Ctrl+Shift+9'],
  ['Выравнивание: лево / центр / право / ширина', 'Ctrl+Shift+L / E / R / J'],
  ['Отступ больше / меньше', 'Tab / Shift+Tab'],
  ['Ссылка', 'Ctrl+K'],
  ['Очистить форматирование', 'Ctrl+\\'],
  ['Отменить / повторить', 'Ctrl+Z / Ctrl+Y'],
  ['Печать', 'Ctrl+P'],
  ['Скрыть меню', 'Ctrl+Shift+F'],
  ['Статистика', 'Ctrl+Shift+C'],
  ['Открыть ссылку', 'Ctrl+клик'],
]

function Shortcuts() {
  return (
    <table className="gd-stats gd-keys">
      <tbody>
        {SHORTCUTS.map(([a, k]) => (
          <tr key={a}>
            <td>{a}</td>
            <td>
              <kbd>{k}</kbd>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Боковая панель «Детали урока» — те же поля, что в журнале. */
function LessonDetails(props: {
  lesson: Lesson
  studentName?: string
  onChange: (patch: Partial<Lesson>) => void
  onClose: () => void
}) {
  const { lesson, onChange } = props
  const toggleTopic = (id: string) =>
    onChange({ topics: lesson.topics.includes(id) ? lesson.topics.filter((t) => t !== id) : [...lesson.topics, id] })
  return (
    <aside className="gd-details" aria-label="Детали урока">
      <div className="gd-outline-head">
        <span>Детали урока</span>
        <button className="gd-tb" title="Закрыть" onClick={props.onClose}>
          <X size={16} />
        </button>
      </div>
      {props.studentName && (
        <p className="gd-details-student">
          <Link to={`/students/${lesson.studentId}`}>{props.studentName}</Link>
        </p>
      )}
      <div className="gd-details-row">
        <label className="gd-field">
          <span>Дата</span>
          <input
            type="date"
            value={lesson.date}
            onChange={(e) => e.target.value && onChange({ date: e.target.value })}
          />
        </label>
        <label className="gd-field">
          <span>Минут</span>
          <input
            type="number"
            min={0}
            step={15}
            value={lesson.durationMin}
            onChange={(e) => onChange({ durationMin: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
      </div>
      <label className="gd-check">
        <input type="checkbox" checked={lesson.paid} onChange={(e) => onChange({ paid: e.target.checked })} />
        <span>Оплачен</span>
      </label>
      <div className="gd-field">
        <span>Темы</span>
        <div className="gd-chips">
          {SKILLS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={lesson.topics.includes(s.id) ? 'is-on' : undefined}
              aria-pressed={lesson.topics.includes(s.id)}
              onClick={() => toggleTopic(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>
      <label className="gd-field">
        <span>Домашнее задание</span>
        <textarea rows={2} value={lesson.homework} onChange={(e) => onChange({ homework: e.target.value })} />
      </label>
      <label className="gd-field">
        <span>Заметки по уроку</span>
        <textarea rows={3} value={lesson.notes} onChange={(e) => onChange({ notes: e.target.value })} />
      </label>
      <p className="gd-details-hint">Сохраняется само. Ученик документ не видит.</p>
    </aside>
  )
}
