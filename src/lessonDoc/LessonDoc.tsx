import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  ChevronDown,
  CloudAlert,
  CloudCheck,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Highlighter,
  Italic,
  Library,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Printer,
  Redo2,
  RemoveFormatting,
  Strikethrough,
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
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { formatDate, today } from '../dates'
import { newId } from '../db'
import { useQuickStart } from '../quickStart'
import { SKILLS, skillName } from '../sat'
import type { Lesson, Material } from '../types'
import { useStore } from '../useStore'
import {
  BLOCK_STYLES,
  EMPTY_FORMAT,
  HIGHLIGHTS,
  TEXT_COLORS,
  cleanDocHtml,
  docIsBlank,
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
  setHighlight,
  standaloneHtml,
  toggleList,
  type BlockStyleId,
  type FormatState,
} from './editor'
import { DropButton, MenuList, Tb } from './Menus'
import { keepFocus, useDismiss } from './popup'
import './lessonDoc.css'

const SAVE_DELAY = 800
const OUTLINE_KEY = 'verbal-crm:lesson-doc-outline'
/** Цвет текста по умолчанию на бумаге (как --text светлой темы). */
const INK = '#111318'

function loadOutline(): boolean {
  try {
    const v = localStorage.getItem(OUTLINE_KEY)
    return v === null ? window.innerWidth >= 1280 : v === '1'
  } catch {
    return false
  }
}

/** Документ урока: план или конспект поверх записи урока в журнале. */
export function LessonDoc() {
  const { id } = useParams()
  const { db } = useStore()
  const lesson = db.lessons.find((l) => l.id === id)

  if (!lesson) {
    return (
      <div className="page">
        <p>Урок не найден — возможно, его удалили.</p>
        <Link to="/">← На обзор</Link>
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

interface LinkEdit {
  href: string
  text: string
  existing: boolean
  library: boolean
}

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
  const [outline, setOutline] = useState(loadOutline)
  const [details, setDetails] = useState(false)
  const [headings, setHeadings] = useState<Heading[]>([])
  const [empty, setEmpty] = useState(!lesson.body)
  const [linkEdit, setLinkEdit] = useState<LinkEdit | null>(null)
  const [bubble, setBubble] = useState<{ href: string; x: number; y: number } | null>(null)

  const toggleOutline = () => {
    setOutline(!outline)
    try {
      localStorage.setItem(OUTLINE_KEY, outline ? '0' : '1')
    } catch {
      // настройка вида — не страшно, если не запомнится
    }
  }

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
      if (text) list.push({ level: Number(h.tagName[1]), text, index })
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

  useEffect(() => {
    const onScroll = () => setBubble((b) => (b ? null : b))
    document.addEventListener('selectionchange', refresh)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('selectionchange', refresh)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [refresh])

  // Панели сдвигают лист — подсказка ссылки едет вместе с текстом.
  useEffect(() => {
    const id = requestAnimationFrame(refresh)
    return () => cancelAnimationFrame(id)
  }, [refresh, details, outline])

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
  const list = (kind: 'ul' | 'ol' | 'check') => run((el) => toggleList(el, kind))
  const clearFormat = () =>
    run((el) => {
      exec('removeFormat')
      exec('unlink')
      setBlockStyle(el, 'p')
    })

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
  }

  const closeLink = () => {
    setLinkEdit(null)
    editorRef.current?.focus()
    restoreRange(rangeRef.current)
  }

  const applyLink = (href: string, text: string) => {
    const url = normalizeUrl(href)
    const el = editorRef.current
    if (!url || !el) return
    el.focus()
    insertLink(url, text, rangeRef.current)
    setLinkEdit(null)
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

  const print = () => {
    flush()
    window.print()
  }

  const docTitle = () => (meta.title ?? '').trim() || defaultTitle(meta)

  const download = (kind: 'doc' | 'txt') => {
    const body = editorRef.current?.innerHTML ?? ''
    const name =
      docTitle()
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim() || 'Урок'
    if (kind === 'txt') downloadFile(`${name}.txt`, 'text/plain;charset=utf-8', docText(body))
    else downloadFile(`${name}.doc`, 'application/msword', standaloneHtml(docTitle(), body))
  }

  const copyForStudent = () => {
    flush()
    openQuickStart({
      title: 'Копия для другого ученика',
      hint: 'У выбранного ученика появится урок на сегодня с этим же планом.',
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
    if (!confirm('Удалить урок вместе с планом? Это нельзя отменить.')) return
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
      return handled(() => setStyle((['p', 'h1', 'h2', 'h3'] as const)[Number(code.slice(5))]))
    }
    if (mod && e.shiftKey && code === 'Digit7') return handled(() => list('ol'))
    if (mod && e.shiftKey && code === 'Digit8') return handled(() => list('ul'))
    if (mod && e.shiftKey && code === 'Digit9') return handled(() => list('check'))
    if (mod && e.shiftKey && code === 'KeyL') return handled(() => run(() => setAlign('left')))
    if (mod && e.shiftKey && code === 'KeyE') return handled(() => run(() => setAlign('center')))
    if (mod && e.shiftKey && code === 'KeyR') return handled(() => run(() => setAlign('right')))
    if (mod && code === 'Backslash') return handled(clearFormat)
    if (mod && code === 'KeyK') return handled(() => openLink())
    if (e.altKey && e.shiftKey && code === 'Digit5') return handled(() => toggle('strikeThrough'))
    if (code === 'Tab' && !mod) {
      if (fmt.list || e.shiftKey) return handled(() => run((el) => indent(el, e.shiftKey ? -1 : 1)))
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
    if (li && e.clientX - li.getBoundingClientRect().left < 24) {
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
    h?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const saving = unsaved || sync.saving
  const saveLabel = sync.error ? 'Не удалось сохранить' : saving ? 'Сохранение…' : 'Сохранено'
  const styleLabel = BLOCK_STYLES.find((s) => s.id === fmt.block)?.label ?? 'Текст'
  const AlignIcon = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[fmt.align]

  return (
    <div className={`ld ${outline ? 'has-outline' : ''} ${details ? 'has-details' : ''}`}>
      <div className="ld-head">
        <nav className="ld-crumbs" aria-label="Навигация">
          <Link to="/students">Ученики</Link>
          <span aria-hidden="true">/</span>
          {student ? <Link to={`/students/${student.id}`}>{student.name}</Link> : <span>Ученик удалён</span>}
          <span aria-hidden="true">/</span>
          <span>Урок {formatDate(meta.date)}</span>
        </nav>
        <div className="ld-titlerow">
          <input
            className="ld-title"
            value={meta.title ?? ''}
            placeholder={defaultTitle(meta)}
            aria-label="Тема урока"
            onChange={(e) => updateMeta({ title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                editorRef.current?.focus()
              }
            }}
          />
          <div className="ld-actions">
            <span
              className={`ld-save ${sync.error ? 'is-error' : ''}`}
              title={sync.error ?? saveLabel}
              aria-live="polite"
            >
              {sync.error ? (
                <CloudAlert size={15} aria-hidden="true" />
              ) : saving ? (
                <CloudUpload size={15} aria-hidden="true" />
              ) : (
                <CloudCheck size={15} aria-hidden="true" />
              )}
              <span>{saveLabel}</span>
            </span>
            <button className={`btn ${details ? 'btn-on' : ''}`} onClick={() => setDetails(!details)}>
              <NotebookPen size={15} aria-hidden="true" /> Детали урока
            </button>
            <DropButton
              label="Ещё"
              className="btn ld-more"
              align="right"
              button={<MoreHorizontal size={16} aria-hidden="true" />}
            >
              {(close) => (
                <MenuList
                  onDone={close}
                  items={[
                    { label: 'Копия для другого ученика', icon: <Copy size={15} />, onSelect: copyForStudent },
                    {
                      label: 'Скачать',
                      icon: <Download size={15} />,
                      sub: [
                        { label: 'Документ Word (.doc)', onSelect: () => download('doc') },
                        { label: 'Текст (.txt)', onSelect: () => download('txt') },
                      ],
                    },
                    { label: 'Печать', icon: <Printer size={15} />, keys: 'Ctrl+P', onSelect: print },
                    'sep',
                    { label: 'Удалить урок', icon: <Trash2 size={15} />, danger: true, onSelect: deleteLesson },
                  ]}
                />
              )}
            </DropButton>
          </div>
        </div>
        <div className="ld-meta">
          <span>
            {formatDate(meta.date)} · {meta.durationMin} мин
          </span>
          {meta.topics.map((t) => (
            <span key={t} className="chip chip-on small">
              {skillName(t)}
            </span>
          ))}
          {meta.topics.length === 0 && (
            <button className="ld-link" onClick={() => setDetails(true)}>
              + темы урока
            </button>
          )}
          <span className={`badge ${meta.paid ? 'badge-active' : 'badge-unpaid'}`}>
            {meta.paid ? 'оплачен' : 'не оплачен'}
          </span>
        </div>
      </div>

      <div className="ld-toolbar" role="toolbar" aria-label="Форматирование" onMouseDown={keepFocus}>
        <Tb label="Отменить" keys="Ctrl+Z" onClick={() => toggle('undo')}>
          <Undo2 size={16} />
        </Tb>
        <Tb label="Повторить" keys="Ctrl+Y" onClick={() => toggle('redo')}>
          <Redo2 size={16} />
        </Tb>
        <span className="ld-sep" />
        <DropButton
          label="Стиль абзаца"
          className="ld-tb ld-tb-style"
          button={
            <>
              <span>{styleLabel}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </>
          }
        >
          {(close) => (
            <div className="ld-menu ld-styles" role="menu">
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
                  <span className={`ld-sample-${s.id}`}>{s.label}</span>
                  <span className="ld-menu-keys">{s.keys}</span>
                </button>
              ))}
            </div>
          )}
        </DropButton>
        <span className="ld-sep" />
        <Tb label="Жирный" keys="Ctrl+B" on={fmt.bold} onClick={() => toggle('bold')}>
          <Bold size={16} />
        </Tb>
        <Tb label="Курсив" keys="Ctrl+I" on={fmt.italic} onClick={() => toggle('italic')}>
          <Italic size={16} />
        </Tb>
        <Tb label="Подчёркнутый" keys="Ctrl+U" on={fmt.underline} onClick={() => toggle('underline')}>
          <Underline size={16} />
        </Tb>
        <Tb label="Зачёркнутый" keys="Alt+Shift+5" on={fmt.strike} onClick={() => toggle('strikeThrough')}>
          <Strikethrough size={16} />
        </Tb>
        <DropButton
          label="Цвет текста"
          button={
            <span className="ld-colorbtn">
              <Baseline size={16} />
              <i style={{ background: fmt.color || INK }} />
            </span>
          }
        >
          {(close) => (
            <Swatches
              colors={TEXT_COLORS}
              value={fmt.color}
              reset="Обычный"
              onPick={(c) => {
                close()
                run(() => setColor(c ?? INK))
              }}
            />
          )}
        </DropButton>
        <DropButton
          label="Выделение цветом"
          button={
            <span className="ld-colorbtn">
              <Highlighter size={16} />
              <i style={{ background: fmt.highlight || 'transparent' }} />
            </span>
          }
        >
          {(close) => (
            <Swatches
              colors={HIGHLIGHTS}
              value={fmt.highlight}
              reset="Без выделения"
              fill
              onPick={(c) => {
                close()
                run(() => setHighlight(c))
              }}
            />
          )}
        </DropButton>
        <span className="ld-sep" />
        <Tb label="Ссылка" keys="Ctrl+K" onClick={() => openLink()}>
          <LinkIcon size={16} />
        </Tb>
        <Tb label="Сет или методичка из Материалов" onClick={() => openLink(true)}>
          <Library size={16} />
        </Tb>
        <span className="ld-sep" />
        <DropButton
          label="Выравнивание"
          button={
            <>
              <AlignIcon size={16} />
              <ChevronDown size={12} aria-hidden="true" />
            </>
          }
        >
          {(close) => (
            <div className="ld-iconrow">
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
                  <Icon size={16} />
                </Tb>
              ))}
            </div>
          )}
        </DropButton>
        <Tb label="Чек-лист" keys="Ctrl+Shift+9" on={fmt.list === 'check'} onClick={() => list('check')}>
          <ListChecks size={16} />
        </Tb>
        <Tb label="Маркированный список" keys="Ctrl+Shift+8" on={fmt.list === 'ul'} onClick={() => list('ul')}>
          <List size={16} />
        </Tb>
        <Tb label="Нумерованный список" keys="Ctrl+Shift+7" on={fmt.list === 'ol'} onClick={() => list('ol')}>
          <ListOrdered size={16} />
        </Tb>
        <span className="ld-sep" />
        <Tb label="Очистить форматирование" keys="Ctrl+\" onClick={clearFormat}>
          <RemoveFormatting size={16} />
        </Tb>
        <span className="ld-toolbar-end">
          <Tb label={outline ? 'Скрыть содержание' : 'Показать содержание'} on={outline} onClick={toggleOutline}>
            <ListTree size={16} />
          </Tb>
        </span>
      </div>

      <div className="ld-body">
        {outline && (
          <aside className="ld-outline" aria-label="Содержание">
            <div className="ld-side-head">Содержание</div>
            {headings.length === 0 ? (
              <p className="muted small">Заголовки из плана появятся здесь.</p>
            ) : (
              <ul>
                {headings.map((h) => (
                  <li key={h.index} style={{ paddingLeft: (h.level - 1) * 12 }}>
                    <button onClick={() => scrollToHeading(h.index)}>{h.text}</button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}

        <div className="ld-paper">
          <div
            ref={editorRef}
            className={`ld-doc ${empty ? 'is-empty' : ''}`}
            contentEditable
            suppressContentEditableWarning
            spellCheck
            lang="ru"
            role="textbox"
            aria-multiline="true"
            aria-label="План урока"
            data-placeholder="План урока: цель, разминка, теория, практика, ДЗ…"
            onInput={onInput}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onMouseDown={onMouseDown}
            onClick={onClick}
            onBlur={flush}
          />
        </div>

        {details && <LessonDetails lesson={meta} onChange={updateMeta} onClose={() => setDetails(false)} />}
      </div>

      {bubble && !linkEdit && (
        <div className="ld-bubble" style={{ left: bubble.x, top: bubble.y }} onMouseDown={keepFocus}>
          <a href={bubble.href} target="_blank" rel="noopener noreferrer" className="ld-bubble-link">
            <ExternalLink size={14} aria-hidden="true" />
            <span>{bubble.href}</span>
          </a>
          <Tb label="Изменить ссылку" onClick={() => openLink()}>
            <Pencil size={14} />
          </Tb>
          <Tb label="Убрать ссылку" onClick={removeLink}>
            <Unlink size={14} />
          </Tb>
        </div>
      )}

      {linkEdit && <LinkDialog initial={linkEdit} materials={db.materials} onApply={applyLink} onClose={closeLink} />}
    </div>
  )
}

function defaultTitle(lesson: Lesson): string {
  return `Урок ${formatDate(lesson.date)}`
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

function Swatches(props: {
  colors: { value: string; label: string }[]
  value: string
  reset: string
  fill?: boolean
  onPick: (c: string | null) => void
}) {
  return (
    <div className="ld-swatches">
      <button type="button" className="ld-swatch-reset" onClick={() => props.onPick(null)}>
        <span className="ld-swatch is-none" aria-hidden="true" />
        {props.reset}
      </button>
      <div className="ld-swatch-row">
        {props.colors.map((c) => (
          <button
            key={c.value}
            type="button"
            className={`ld-swatch ${props.value === c.value ? 'is-on' : ''}`}
            style={props.fill ? { background: c.value } : { color: c.value }}
            title={c.label}
            aria-label={c.label}
            onClick={() => props.onPick(c.value)}
          >
            {!props.fill && 'A'}
          </button>
        ))}
      </div>
    </div>
  )
}

function linkFor(m: Material): string | null {
  if (m.setId) return `#/sets/${m.setId}`
  if (m.kind === 'guide') return `#/materials/guides/${m.id}`
  return normalizeUrl(m.url)
}

function LinkDialog(props: {
  initial: LinkEdit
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
    <div className="ld-modal-back">
      <div className="ld-modal" ref={ref} role="dialog" aria-label="Ссылка">
        <h2>{initial.library ? 'Ссылка на материал' : initial.existing ? 'Изменить ссылку' : 'Ссылка'}</h2>
        {askText && (
          <label className="field">
            <span>Текст</span>
            <input
              className="input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Текст ссылки"
            />
          </label>
        )}
        <label className="field">
          <span>{initial.library ? 'Сет или методичка' : 'Адрес или название материала'}</span>
          <input
            className="input"
            autoFocus
            value={href}
            onChange={(e) => setHref(e.target.value)}
            placeholder={initial.library ? 'Начните вводить название' : 'https://… или название сета'}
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
          <div className="ld-found">
            {found.map((m) => (
              <button key={m.id} type="button" onClick={() => props.onApply(linkFor(m) ?? '', text || m.title)}>
                {m.kind === 'guide' ? (
                  <FileText size={15} aria-hidden="true" />
                ) : (
                  <Library size={15} aria-hidden="true" />
                )}
                <span>{m.title}</span>
              </button>
            ))}
          </div>
        )}
        {initial.library && found.length === 0 && <p className="muted small">Ничего не нашлось.</p>}
        <div className="row ld-modal-foot">
          <button type="button" className="btn" onClick={props.onClose}>
            Отмена
          </button>
          <button type="button" className="btn btn-primary" disabled={!valid} onClick={() => props.onApply(href, text)}>
            Вставить
          </button>
        </div>
      </div>
    </div>
  )
}

/** Боковая панель «Детали урока» — те же поля, что в журнале. */
function LessonDetails(props: { lesson: Lesson; onChange: (patch: Partial<Lesson>) => void; onClose: () => void }) {
  const { lesson, onChange } = props
  const toggleTopic = (id: string) =>
    onChange({ topics: lesson.topics.includes(id) ? lesson.topics.filter((t) => t !== id) : [...lesson.topics, id] })
  return (
    <aside className="ld-details card" aria-label="Детали урока">
      <div className="ld-side-head">
        <span>Детали урока</span>
        <button className="icon-btn" title="Закрыть" aria-label="Закрыть" onClick={props.onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="field-row">
        <label className="field">
          <span>Дата</span>
          <input
            className="input"
            type="date"
            value={lesson.date}
            onChange={(e) => e.target.value && onChange({ date: e.target.value })}
          />
        </label>
        <label className="field ld-minutes">
          <span>Минут</span>
          <input
            className="input"
            type="number"
            min={0}
            step={15}
            value={lesson.durationMin}
            onChange={(e) => onChange({ durationMin: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
      </div>
      <label className="field checkbox">
        <input type="checkbox" checked={lesson.paid} onChange={(e) => onChange({ paid: e.target.checked })} />
        <span>Оплачен</span>
      </label>
      <div className="field">
        <span>Темы</span>
        <div className="chips">
          {SKILLS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`chip small ${lesson.topics.includes(s.id) ? 'chip-on' : ''}`}
              aria-pressed={lesson.topics.includes(s.id)}
              onClick={() => toggleTopic(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Домашнее задание</span>
        <textarea
          className="input"
          rows={2}
          value={lesson.homework}
          onChange={(e) => onChange({ homework: e.target.value })}
        />
      </label>
      <label className="field">
        <span>Заметки по уроку</span>
        <textarea
          className="input"
          rows={3}
          value={lesson.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
        />
      </label>
      <p className="muted small">Сохраняется само. Ученик план не видит.</p>
    </aside>
  )
}
