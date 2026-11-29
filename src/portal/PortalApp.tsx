import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  FileCheck2,
  Flag,
  Home as HomeIcon,
  Layers,
  ListChecks,
  RotateCcw,
  SpellCheck,
  Target,
  Timer,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { ScoreChart } from '../components/ScoreChart'
import { SkillChip } from '../components/SkillChip'
import { daysUntil, plural, pluralDays, toIsoDate } from '../dates'
import {
  fetchPortalHome,
  rememberPortal,
  type PortalAssignment,
  type PortalHome,
  type PortalLesson,
  type PortalGrammar,
  type PortalVocab,
} from '../portal'
import { SKILLS, skillName, skillTone } from '../sat'
import { supabase } from '../supabase'
import { TELEGRAM_BOT, botLink, fetchPortalTelegram, formatCode, type PortalTelegram } from '../telegram'
import { demoHome } from './demo'
import './portal.css'

// Кабинет ученика: постоянная ссылка #/me/<token>[/<раздел>], без входа. Только чтение: отсюда ученик
// переходит к заданиям (#/solve/<token>), в тренер слов (#/vocab/<token>) и грамматики (#/grammar/<token>).
// #/me/demo — демо с выдуманным учеником. Блоки-«затычки» (Soon) показывают, что появится позже.

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Минимум вопросов по навыку, чтобы называть его сильным или слабым (как MIN_SAMPLE в analytics.ts) */
const MIN_SAMPLE = 10
const WEAK_BELOW = 0.7
const STRONG_FROM = 0.85

const SECTIONS = [
  { id: 'home', label: 'Главная', icon: HomeIcon },
  { id: 'homework', label: 'Домашние задания', icon: ClipboardList },
  { id: 'tests', label: 'Пробные тесты', icon: FileCheck2 },
  { id: 'analytics', label: 'Аналитика', icon: BarChart3 },
  { id: 'lessons', label: 'Уроки', icon: CalendarDays },
  { id: 'exam', label: 'Путь к экзамену', icon: Target },
  { id: 'vocab', label: 'Словарь', icon: BookOpen },
  { id: 'grammar', label: 'Грамматика', icon: SpellCheck },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[]

type SectionId = (typeof SECTIONS)[number]['id']

/** Раздел из адреса #/me/<token>/<раздел>; неизвестный — главная. */
function sectionFromHash(): SectionId {
  const raw = window.location.hash.split('/')[3] ?? ''
  return SECTIONS.find((s) => s.id === raw)?.id ?? 'home'
}

/** «24 ноября» — дата (YYYY-MM-DD) или момент времени (ISO) по часам ученика. */
function shortDate(value: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

/** «Воскресенье, 29 ноября» — для приветствия на Главной. */
function todayLine(): string {
  const s = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** До экзамена ≤ 14 дней — тёплый тон, как плашка срочности в CRM (docs/DESIGN.md). */
const EXAM_SOON_DAYS = 14

/**
 * Тип дела — иконкой в тоне (docs/DESIGN.md, раздел 11): та же иконка, что у раздела в навигации.
 * Слова — фиолетовый (Words in Context, домен Craft), грамматика — бирюзовый (домен Conventions).
 */
const KIND = {
  homework: { icon: ClipboardList, tone: 'tone-sky' },
  test: { icon: FileCheck2, tone: 'tone-indigo' },
  vocab: { icon: BookOpen, tone: 'tone-violet' },
  grammar: { icon: SpellCheck, tone: 'tone-teal' },
} as const satisfies Record<string, { icon: LucideIcon; tone: string }>

function KindIcon({ kind }: { kind: keyof typeof KIND }) {
  const { icon: Icon, tone } = KIND[kind]
  return (
    <span className={`pt-kind ${tone}`} aria-hidden="true">
      <Icon size={17} />
    </span>
  )
}

/** Одна залитая кнопка на экран: у первого невыполненного дела — primary, у следующих — soft. */
type Emphasis = 'primary' | 'soft' | 'plain'
const btnClass = (e: Emphasis) => `sbtn${e === 'plain' ? '' : ` sbtn-${e}`}`

export function PortalApp({ token }: { token: string }) {
  const demo = token === 'demo'
  // undefined — грузится, null — ссылка не найдена
  const [home, setHome] = useState<PortalHome | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [loadKey, setLoadKey] = useState(0)

  useEffect(() => {
    document.title = 'Мой кабинет — SAT Verbal'
    rememberPortal(token)
  }, [token])

  useEffect(() => {
    if (demo || !supabase) return
    let cancelled = false
    fetchPortalHome(supabase, token).then(
      (h) => {
        if (cancelled) return
        setHome(h)
        setError('')
      },
      (e: unknown) => !cancelled && setError(errText(e)),
    )
    return () => {
      cancelled = true
    }
  }, [demo, token, loadKey])

  if (demo) return <Cabinet home={demoHome()} token={token} demo />

  if (!supabase) {
    return (
      <Message title="Сервис ещё не настроен">
        <p>Напишите преподавателю — ссылка заработает после настройки.</p>
      </Message>
    )
  }
  if (error) {
    return (
      <Message title="Не удалось загрузить кабинет">
        <p className="solve-error">{error}</p>
        <button
          className="sbtn sbtn-primary"
          onClick={() => {
            setError('')
            setHome(undefined)
            setLoadKey((k) => k + 1)
          }}
        >
          Попробовать ещё раз
        </button>
      </Message>
    )
  }
  if (home === undefined) {
    return (
      <div className="solve">
        <p className="solve-muted">Загрузка…</p>
      </div>
    )
  }
  if (home === null) {
    return (
      <Message title="Ссылка не найдена">
        <p>Проверьте ссылку или попросите преподавателя прислать её ещё раз.</p>
      </Message>
    )
  }
  return <Cabinet home={home} token={token} demo={false} />
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="solve">
      <div className="solve-card">
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  )
}

// --- Каркас: боковая панель и разделы ------------------------------------------------

/** Всё, что разделы вычисляют из ответа сервера. */
interface View {
  home: PortalHome
  demo: boolean
  /** Токен кабинета ('demo' в демо) */
  token: string
  /** Адрес раздела кабинета */
  link: (id: SectionId) => string
  todo: PortalAssignment[]
  done: PortalAssignment[]
  vocabDone: boolean
  grammarDone: boolean
  latest: number | null
  examIn: number | null
}

function Cabinet({ home, token, demo }: { home: PortalHome; token: string; demo: boolean }) {
  const [section, setSection] = useState<SectionId>(sectionFromHash)

  useEffect(() => {
    const onHash = () => {
      setSection(sectionFromHash())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const link = (id: SectionId) => `#/me/${token}${id === 'home' ? '' : `/${id}`}`
  const vocab = home.vocab
  const grammar = home.grammar ?? null
  const view: View = {
    home,
    demo,
    token,
    link,
    todo: home.assignments
      .filter((a) => !a.submitted_at)
      // сначала с ближайшим сроком, без срока — в конце
      .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')),
    done: home.assignments.filter((a) => a.submitted_at).sort((a, b) => (b.submitted_at ?? '').localeCompare(a.submitted_at ?? '')),
    vocabDone: Boolean(vocab && vocab.due === 0 && vocab.reviews_today > 0),
    grammarDone: Boolean(grammar && grammar.due === 0 && grammar.reviews_today > 0),
    latest: home.scores.length ? home.scores[home.scores.length - 1].score : home.baseline_score,
    examIn: home.exam_date ? daysUntil(home.exam_date) : null,
  }

  const badges: Partial<Record<SectionId, number>> = {
    homework: view.todo.filter((a) => a.kind !== 'test').length,
    tests: view.todo.filter((a) => a.kind === 'test').length,
    vocab: vocab && !view.vocabDone ? vocab.due : 0,
    grammar: grammar && !view.grammarDone ? grammar.due : 0,
  }

  return (
    <div className="solve portal">
      <aside className="pt-side">
        <div className="pt-brand">
          <span className="pt-brand-mark" aria-hidden="true">
            V
          </span>
          <span>
            {home.student ?? 'Мой кабинет'}
            <small>SAT Reading &amp; Writing{demo && ' · демо'}</small>
          </span>
        </div>
        <nav className="pt-nav" aria-label="Разделы кабинета">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <a key={id} href={link(id)} className={id === section ? 'active' : ''} aria-current={id === section ? 'page' : undefined}>
              <Icon size={16} strokeWidth={2} aria-hidden="true" />
              <span>{label}</span>
              {badges[id] ? <b className="pt-badge">{badges[id]}</b> : null}
            </a>
          ))}
        </nav>
        {view.examIn !== null && view.examIn >= 0 && (
          <a className="pt-side-exam" href={link('exam')}>
            <strong>{view.examIn === 0 ? 'Экзамен сегодня' : `${view.examIn} ${pluralDays(view.examIn)}`}</strong>
            {view.examIn > 0 && <span>до экзамена · {shortDate(home.exam_date!)}</span>}
          </a>
        )}
      </aside>
      <main className="pt-main">
        {section === 'home' && <HomeSection v={view} />}
        {section === 'homework' && <HomeworkSection v={view} />}
        {section === 'tests' && <TestsSection v={view} />}
        {section === 'analytics' && <AnalyticsSection v={view} />}
        {section === 'lessons' && <LessonsSection v={view} />}
        {section === 'exam' && <ExamSection v={view} />}
        {section === 'vocab' && <VocabSection v={view} />}
        {section === 'grammar' && <GrammarSection v={view} />}
      </main>
      <Toast />
    </div>
  )
}

// --- Общие детали --------------------------------------------------------------------

function Head({ title, note }: { title: string; note?: string }) {
  return (
    <header className="pt-head">
      <h1>{title}</h1>
      {note && <p className="solve-muted">{note}</p>}
    </header>
  )
}

function Card({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="pt-card">
      {title && (
        <h2>
          {title} {note && <span className="pt-h-note">{note}</span>}
        </h2>
      )}
      {children}
    </section>
  )
}

/**
 * Что появится в кабинете позже. Раньше это были отдельные пунктирные карточки в каждом разделе — ученику они
 * мешали. Делая функцию, убрать её из списка и добавить настоящий блок в нужный раздел.
 */
const SOON = [
  'работа над ошибками',
  'разбор теста по типам ошибок',
  'комментарий преподавателя к тесту',
  'следующий урок и материалы урока',
  'план до экзамена по неделям',
  'динамика точности по навыкам',
  'список «Мои слова»',
]

function SoonCard() {
  return (
    <section className="pt-card pt-soon">
      <h2>Скоро в кабинете</h2>
      <ul className="pt-soon-list">
        {SOON.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </section>
  )
}

function Tiles({ children }: { children: ReactNode }) {
  return <div className="pt-tiles">{children}</div>
}

function Tile({ value, label, icon: Icon, tone }: { value: number | string; label: string; icon: LucideIcon; tone: string }) {
  return (
    <div className={`pt-tile ${tone}`}>
      <span className="pt-tile-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="pt-tile-value">{value}</span>
      <span className="pt-tile-label">{label}</span>
    </div>
  )
}

/** Короткое сообщение внизу экрана (в демо — почему кнопка ничего не открывает). */
const TOAST_EVENT = 'pt-toast'
const toast = (text: string) => window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: text }))

function Toast() {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let timer: number | undefined
    const onToast = (e: Event) => {
      setText((e as CustomEvent<string>).detail)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setText(null), 3200)
    }
    window.addEventListener(TOAST_EVENT, onToast)
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast)
      window.clearTimeout(timer)
    }
  }, [])
  return text ? (
    <div className="pt-toast" role="status">
      {text}
    </div>
  ) : null
}

/** Кнопка-ссылка на задание; в демо задания не открываются — кнопка объясняет это по нажатию. */
function Go({ token, demo, emphasis, children }: { token: string; demo: boolean; emphasis: Emphasis; children: ReactNode }) {
  const cls = btnClass(emphasis)
  if (demo) {
    return (
      <button className={cls} onClick={() => toast('Это демо: у ученика здесь откроется задание.')}>
        {children}
      </button>
    )
  }
  return (
    <a className={cls} href={`#/solve/${token}`}>
      {children}
    </a>
  )
}

const sizeNote = (a: PortalAssignment) =>
  `${a.questions} ${plural(a.questions, 'вопрос', 'вопроса', 'вопросов')}${a.minutes ? ` · ${a.minutes} мин` : ''}`

function TodoRow({ a, demo, emphasis }: { a: PortalAssignment; demo: boolean; emphasis: Emphasis }) {
  const overdue = a.due_date ? daysUntil(a.due_date) < 0 : false
  return (
    <li className="pt-row">
      <KindIcon kind={a.kind === 'test' ? 'test' : 'homework'} />
      <div className="pt-row-main">
        <div className="pt-row-title">
          {a.title}
          {a.kind === 'test' && <span className="pt-tag">тест</span>}
        </div>
        <div className="pt-row-meta">
          {sizeNote(a)}
          {a.due_date && (
            <span className={overdue ? 'pt-overdue' : ''}>
              {' · '}
              {overdue ? 'срок был' : 'до'} {shortDate(a.due_date)}
            </span>
          )}
          {a.started_at && ' · начато'}
        </div>
      </div>
      <Go token={a.token} demo={demo} emphasis={emphasis}>
        {a.started_at ? 'Продолжить' : 'Начать'}
      </Go>
    </li>
  )
}

function DoneRow({ a, demo }: { a: PortalAssignment; demo: boolean }) {
  const pct = a.total_count ? Math.round(((a.correct_count ?? 0) / a.total_count) * 100) : null
  // как пороги навыков в Аналитике: ≥ 85% — хорошо, < 70% — подтянуть
  const tone = pct === null ? '' : pct >= STRONG_FROM * 100 ? 'tone-green' : pct < WEAK_BELOW * 100 ? 'tone-amber' : ''
  return (
    <li className="pt-row">
      <KindIcon kind={a.kind === 'test' ? 'test' : 'homework'} />
      <div className="pt-row-main">
        <div className="pt-row-title">{a.title}</div>
        <div className="pt-row-meta">
          {shortDate(a.submitted_at!)}
          {a.total_count !== null && ` · верно ${a.correct_count ?? 0} из ${a.total_count}`}
          {a.score_estimate !== null && ` · примерно ${a.score_estimate} баллов`}
        </div>
      </div>
      {pct !== null && <span className={`pt-result ${tone}`}>{pct}%</span>}
      <Go token={a.token} demo={demo} emphasis="plain">
        Разбор
      </Go>
    </li>
  )
}

function VocabRow({ vocab, done, emphasis }: { vocab: PortalVocab; done: boolean; emphasis: Emphasis }) {
  return (
    <li className="pt-row">
      <KindIcon kind="vocab" />
      <div className="pt-row-main">
        <div className="pt-row-title">Слова на сегодня</div>
        <div className="pt-row-meta">
          {done
            ? 'Сегодня уже занимался ✓'
            : vocab.due > 0
              ? `${vocab.due} ${plural(vocab.due, 'слово ждёт', 'слова ждут', 'слов ждут')} повторения`
              : 'Новые слова и повторение — 10 минут'}
        </div>
      </div>
      <a className={btnClass(done ? 'plain' : emphasis)} href={`#/vocab/${vocab.token}`}>
        {done ? 'Открыть' : 'Тренировать'}
      </a>
    </li>
  )
}

function GrammarRow({ grammar, done, emphasis }: { grammar: PortalGrammar; done: boolean; emphasis: Emphasis }) {
  return (
    <li className="pt-row">
      <KindIcon kind="grammar" />
      <div className="pt-row-main">
        <div className="pt-row-title">Грамматика на сегодня</div>
        <div className="pt-row-meta">
          {done
            ? 'Сегодня уже занимался ✓'
            : grammar.due > 0
              ? `${grammar.due} ${plural(grammar.due, 'правило ждёт', 'правила ждут', 'правил ждут')} повторения`
              : 'Новое правило и повторение — 5–10 минут'}
        </div>
      </div>
      <a className={btnClass(done ? 'plain' : emphasis)} href={`#/grammar/${grammar.token}`}>
        {done ? 'Открыть' : 'Тренировать'}
      </a>
    </li>
  )
}

/** Напоминания в Telegram: код для бота или «уже подключён». */
function TelegramCard({ token, demo }: { token: string; demo: boolean }) {
  const [tg, setTg] = useState<PortalTelegram | null>(
    demo ? { linked: false, code: 'K7M4QX', username: '', reminders: true, remind_hour: 19 } : null,
  )
  useEffect(() => {
    if (demo || !supabase) return
    let cancelled = false
    fetchPortalTelegram(supabase, token).then(
      (t) => !cancelled && setTg(t),
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [token, demo])
  if (!tg) return null
  return (
    <Card title="Напоминания в Telegram">
      {tg.linked ? (
        <p className="pt-fine">
          Подключено{tg.username ? ` (@${tg.username})` : ''} ✓{' '}
          {tg.reminders
            ? `Бот напомнит про тренеры в ${tg.remind_hour}:00, если ты ещё не занимался.`
            : 'Напоминания выключены — включить: /remind в боте.'}
        </p>
      ) : (
        <>
          <p className="pt-fine">
            Бот @{TELEGRAM_BOT} каждый вечер напомнит про тренеры, а кнопка «Кабинет» в боте откроет всё сразу. Нажми кнопку — код
            отправится сам. Или отправь боту код вручную.
          </p>
          {tg.code && <p className="pt-tg-code">{formatCode(tg.code)}</p>}
        </>
      )}
      <a className="sbtn sbtn-soft" href={demo ? botLink() : botLink(tg.linked ? null : tg.code)} target="_blank" rel="noreferrer">
        {tg.linked ? 'Открыть бота' : 'Подключить Telegram'}
      </a>
    </Card>
  )
}

/** Последний урок на Главной: название (или темы, если названия нет) и домашнее задание. */
function LessonBody({ lesson }: { lesson: PortalLesson }) {
  const name = lesson.title || lesson.topics.map(skillName).join(', ')
  return (
    <>
      {name && <div className="pt-lesson-title">{name}</div>}
      {lesson.title && lesson.topics.length > 0 && <Topics topics={lesson.topics} />}
      {lesson.homework ? (
        <div>
          <div className="pt-label">Домашнее задание</div>
          <p className="pt-homework">{lesson.homework}</p>
        </div>
      ) : (
        !name && <p className="solve-muted">Тема и задание к уроку не записаны.</p>
      )}
    </>
  )
}

/** Темы урока — чипы в цвете домена, как в CRM. */
function Topics({ topics }: { topics: string[] }) {
  return (
    <span className="pt-topics">
      {topics.map((t) => (
        <SkillChip key={t} id={t} />
      ))}
    </span>
  )
}

// --- Разделы -------------------------------------------------------------------------

function HomeSection({ v }: { v: View }) {
  const { home, todo, vocabDone, grammarDone } = v
  const vocab = home.vocab
  const grammar = home.grammar ?? null
  const lesson = home.lessons[0]
  const left = home.target_score !== null && v.latest !== null ? Math.max(0, home.target_score - v.latest) : null
  // одно следующее действие: первое несданное задание, иначе слова, иначе грамматика
  const vocabNext = todo.length === 0 && Boolean(vocab) && !vocabDone
  const grammarNext = todo.length === 0 && (!vocab || vocabDone) && !grammarDone
  return (
    <>
      <Head title={home.student ? `${home.student}, привет!` : 'Привет!'} note={`${todayLine()} · что сделать сегодня и где ты сейчас`} />
      <Tiles>
        {v.examIn !== null && v.examIn >= 0 && (
          <Tile
            icon={CalendarClock}
            tone={v.examIn <= EXAM_SOON_DAYS ? 'tone-amber' : 'tone-sky'}
            value={v.examIn === 0 ? 'сегодня' : v.examIn}
            label={v.examIn === 0 ? 'экзамен' : `${pluralDays(v.examIn)} до экзамена`}
          />
        )}
        {v.latest !== null && (
          <Tile icon={TrendingUp} tone="tone-violet" value={v.latest} label={home.scores.length ? 'последний балл' : 'стартовый балл'} />
        )}
        {home.target_score !== null && <Tile icon={Target} tone="tone-teal" value={home.target_score} label="цель" />}
        {left !== null ? (
          <Tile
            icon={left === 0 ? CircleCheck : Flag}
            tone={left === 0 ? 'tone-green' : 'tone-pink'}
            value={left === 0 ? '✓' : `+${left}`}
            label={left === 0 ? 'цель достигнута' : 'осталось до цели'}
          />
        ) : (
          <Tile
            icon={ClipboardList}
            tone="tone-sky"
            value={todo.length}
            label={plural(todo.length, 'задание ждёт', 'задания ждут', 'заданий ждут')}
          />
        )}
      </Tiles>

      <div className="pt-cols">
        <div className="pt-col">
          <Card title="Сделать сейчас">
            {todo.length === 0 && (!vocab || vocabDone) && (!grammar || grammarDone) && (
              <p className="solve-muted">Новых заданий нет — всё сделано.</p>
            )}
            <ul className="pt-list">
              {todo.slice(0, 4).map((a, i) => (
                <TodoRow key={a.token} a={a} demo={v.demo} emphasis={i === 0 ? 'primary' : 'soft'} />
              ))}
              {vocab && <VocabRow vocab={vocab} done={vocabDone} emphasis={vocabNext ? 'primary' : 'soft'} />}
              {grammar && <GrammarRow grammar={grammar} done={grammarDone} emphasis={grammarNext ? 'primary' : 'soft'} />}
            </ul>
            {todo.length > 4 && (
              <a className="pt-more" href={v.link('homework')}>
                Все задания · {todo.length}
              </a>
            )}
          </Card>
        </div>
        <div className="pt-col">
          {lesson && (
            <Card title="Последний урок" note={shortDate(lesson.date)}>
              <LessonBody lesson={lesson} />
              <a className="pt-more" href={v.link('lessons')}>
                Все уроки
              </a>
            </Card>
          )}
          {TELEGRAM_BOT && (vocab || grammar) && <TelegramCard token={v.token} demo={v.demo} />}
          <SoonCard />
        </div>
      </div>
    </>
  )
}

function HomeworkSection({ v }: { v: View }) {
  const todo = v.todo.filter((a) => a.kind !== 'test')
  const done = v.done.filter((a) => a.kind !== 'test')
  return (
    <>
      <Head title="Домашние задания" note="Сеты вопросов от преподавателя: что нужно решить и что уже сдано." />
      <Card title="Нужно сделать" note={todo.length ? String(todo.length) : undefined}>
        {todo.length === 0 && <p className="solve-muted">Несданных заданий нет.</p>}
        <ul className="pt-list">
          {todo.map((a, i) => (
            <TodoRow key={a.token} a={a} demo={v.demo} emphasis={i === 0 ? 'primary' : 'soft'} />
          ))}
        </ul>
      </Card>
      <Card title="Сдано" note={done.length ? String(done.length) : undefined}>
        {done.length === 0 && <p className="solve-muted">Сданные задания появятся здесь вместе с разбором.</p>}
        <ul className="pt-list">
          {done.map((a) => (
            <DoneRow key={a.token} a={a} demo={v.demo} />
          ))}
        </ul>
      </Card>
    </>
  )
}

function TestsSection({ v }: { v: View }) {
  const todo = v.todo.filter((a) => a.kind === 'test')
  const done = v.done.filter((a) => a.kind === 'test')
  return (
    <>
      <Head title="Пробные тесты" note="В формате экзамена: модули с таймером, после сдачи — оценка балла и разбор каждого вопроса." />
      {todo.length > 0 && (
        <Card title="Нужно пройти">
          <ul className="pt-list">
            {todo.map((a, i) => (
              <TodoRow key={a.token} a={a} demo={v.demo} emphasis={i === 0 ? 'primary' : 'soft'} />
            ))}
          </ul>
        </Card>
      )}
      <Card title="Пройденные тесты" note={done.length ? String(done.length) : undefined}>
        {done.length === 0 && (
          <p className="solve-muted">Пройденных тестов пока нет. После сдачи здесь будет балл и разбор каждого вопроса.</p>
        )}
        <ul className="pt-list">
          {done.map((a) => (
            <DoneRow key={a.token} a={a} demo={v.demo} />
          ))}
        </ul>
      </Card>
    </>
  )
}

function AnalyticsSection({ v }: { v: View }) {
  const { skills } = v.home
  const all = Object.values(skills)
  const total = all.reduce((a, s) => a + s.total, 0)
  const correct = all.reduce((a, s) => a + s.correct, 0)
  const time = all.reduce((a, s) => a + s.time_sec, 0)
  const solved = SKILLS.filter((s) => skills[s.id]?.total)
    .map((s) => ({ ...s, st: skills[s.id], acc: skills[s.id].correct / skills[s.id].total }))
    // от слабого к сильному; навыки, где решено мало вопросов, — в конце: по ним выводы делать рано
    .sort((a, b) => Number(a.st.total < MIN_SAMPLE) - Number(b.st.total < MIN_SAMPLE) || a.acc - b.acc)
  const untouched = SKILLS.filter((s) => !skills[s.id]?.total)
  return (
    <>
      <Head title="Аналитика" note="Как ты решаешь вопросы каждого типа — по всем сданным заданиям и тестам." />
      {total === 0 ? (
        <Card>
          <p className="solve-muted">Данных пока нет: аналитика появится после первых сданных заданий.</p>
        </Card>
      ) : (
        <>
          <Tiles>
            <Tile icon={CircleCheck} tone="tone-teal" value={`${Math.round((correct / total) * 100)}%`} label="верных ответов" />
            <Tile
              icon={ListChecks}
              tone="tone-sky"
              value={total}
              label={plural(total, 'вопрос решён', 'вопроса решено', 'вопросов решено')}
            />
            <Tile icon={Timer} tone="tone-violet" value={`${Math.round(time / total)} с`} label="в среднем на вопрос" />
          </Tiles>
          <Card title="Точность по навыкам" note="сверху — что подтянуть">
            <div className="pt-skills">
              {solved.map(({ id, name, st, acc }) => {
                const level = st.total < MIN_SAMPLE ? 'few' : acc < WEAK_BELOW ? 'weak' : acc >= STRONG_FROM ? 'strong' : 'ok'
                return (
                  <div key={id} className={`pt-skill pt-skill-${level} ${skillTone(id)}`}>
                    <span className="pt-skill-name">{name}</span>
                    <span className="pt-bar" aria-hidden="true">
                      <span style={{ width: `${Math.round(acc * 100)}%` }} />
                    </span>
                    <span className="pt-skill-num">
                      {Math.round(acc * 100)}%<small>{`${st.correct}/${st.total}`}</small>
                    </span>
                  </div>
                )
              })}
            </div>
            {untouched.length > 0 && <p className="solve-muted pt-fine">Ещё не решал: {untouched.map((s) => s.name).join(', ')}.</p>}
          </Card>
        </>
      )}
    </>
  )
}

/**
 * ДЗ к уроку — задания, выданные со дня урока до следующего урока. Если заданий нет, а ДЗ записано словами,
 * статус неизвестен: показываем просто «ДЗ задано».
 */
function homeworkStatus(lesson: PortalLesson, nextDate: string | null, assignments: PortalAssignment[]) {
  const given = assignments.filter((a) => {
    const d = toIsoDate(new Date(a.created_at))
    return d >= lesson.date && (nextDate === null || d < nextDate)
  })
  if (given.length) {
    const sent = given.filter((a) => a.submitted_at).length
    if (sent === given.length) return { tone: 'ok', text: 'ДЗ сдано' }
    if (sent > 0) return { tone: 'part', text: `ДЗ: сдано ${sent} из ${given.length}` }
    return nextDate === null ? { tone: 'wait', text: 'ДЗ в работе' } : { tone: 'warn', text: 'ДЗ не сдано' }
  }
  return lesson.homework ? { tone: 'none', text: 'ДЗ задано' } : null
}

function LessonsSection({ v }: { v: View }) {
  const { lessons, lessons_count, assignments } = v.home
  return (
    <>
      <Head title="Уроки" note="Что проходили на занятиях и сдано ли домашнее задание." />
      <Card title="История уроков" note={lessons_count ? String(lessons_count) : undefined}>
        {lessons.length === 0 && <p className="solve-muted">Уроков пока не было.</p>}
        <ul className="pt-list">
          {lessons.map((l, i) => {
            const hw = homeworkStatus(l, i > 0 ? lessons[i - 1].date : null, assignments)
            const name = l.title || l.topics.map(skillName).join(', ') || 'Урок без темы'
            return (
              <li key={`${l.date}-${i}`} className="pt-row pt-lesson-row">
                <span className="pt-lesson-n">{lessons_count - i}</span>
                <div className="pt-row-main">
                  <div className="pt-row-title">{name}</div>
                  <div className="pt-row-meta pt-row-meta-flex">
                    {shortDate(l.date)}
                    {l.title && l.topics.length > 0 && <Topics topics={l.topics} />}
                  </div>
                </div>
                {hw && (
                  <span className={`pt-hw pt-hw-${hw.tone}`} title={l.homework || undefined}>
                    {hw.text}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
    </>
  )
}

function ExamSection({ v }: { v: View }) {
  const { home, latest, examIn } = v
  const { baseline_score: start, target_score: target } = home
  const left = target !== null && latest !== null ? Math.max(0, target - latest) : null
  // доля пути от старта до цели
  const share =
    start !== null && target !== null && latest !== null && target > start
      ? Math.min(1, Math.max(0, (latest - start) / (target - start)))
      : null
  return (
    <>
      <Head title="Путь к экзамену" note="Откуда начали, где ты сейчас и сколько осталось до цели." />
      {share !== null && (
        <Card
          title="От старта до цели"
          note={
            examIn !== null && examIn >= 0 ? (examIn === 0 ? 'экзамен сегодня' : `${examIn} ${pluralDays(examIn)} до экзамена`) : undefined
          }
        >
          <div className="pt-path">
            <span className="pt-bar pt-bar-big" aria-hidden="true">
              <span style={{ width: `${Math.round(share * 100)}%` }} />
            </span>
            <div className="pt-path-ends">
              <span>старт {start}</span>
              <strong>
                сейчас {latest}
                {left ? ` · осталось +${left}` : ' · цель достигнута'}
              </strong>
              <span>цель {target}</span>
            </div>
          </div>
        </Card>
      )}

      <Card title="Баллы на пробных тестах">
        {home.scores.length === 0 ? (
          <p className="solve-muted">Баллов пока нет — они появятся после первого пробного теста.</p>
        ) : (
          <>
            <ScoreChart
              scores={home.scores.map((s, i) => ({ id: String(i), studentId: '', notes: '', ...s }))}
              baseline={start}
              target={target}
            />
            <ul className="pt-list">
              {[...home.scores].reverse().map((s, i) => (
                <li key={i} className="pt-row">
                  <div className="pt-row-main">
                    <div className="pt-row-title">{s.source || 'Пробный тест'}</div>
                    <div className="pt-row-meta">{shortDate(s.date)}</div>
                  </div>
                  <span className="pt-pct">{s.score}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  )
}

function VocabSection({ v }: { v: View }) {
  const vocab = v.home.vocab
  return (
    <>
      <Head title="Словарь" note="Тренажёр слов для вопросов Words in Context: каждый день понемногу." />
      {!vocab ? (
        <Card>
          <p className="solve-muted">Тренажёр слов пока не включён — попроси преподавателя его открыть.</p>
        </Card>
      ) : (
        <>
          <Tiles>
            <Tile
              icon={RotateCcw}
              tone="tone-amber"
              value={vocab.due}
              label={plural(vocab.due, 'слово ждёт повторения', 'слова ждут повторения', 'слов ждут повторения')}
            />
            <Tile icon={Layers} tone="tone-sky" value={vocab.started - vocab.known} label="в работе" />
            <Tile icon={CircleCheck} tone="tone-green" value={vocab.known} label="выучено" />
          </Tiles>
          <Card title="Тренировка на сегодня">
            <ul className="pt-list">
              <VocabRow vocab={vocab} done={v.vocabDone} emphasis="primary" />
            </ul>
            <p className="solve-muted pt-fine">
              Слова из вопросов, где ты ошибся, попадают в тренажёр сами. В разборе задания можно нажать на незнакомое слово — оно тоже
              добавится.
            </p>
          </Card>
        </>
      )}
    </>
  )
}

function GrammarSection({ v }: { v: View }) {
  const grammar = v.home.grammar ?? null
  return (
    <>
      <Head title="Грамматика" note="Тренажёр правил Standard English Conventions: сейчас — Boundaries (знаки на границах)." />
      {!grammar ? (
        <Card>
          <p className="solve-muted">Тренажёр грамматики пока не включён — попроси преподавателя его открыть.</p>
        </Card>
      ) : (
        <>
          <Tiles>
            <Tile
              icon={RotateCcw}
              tone="tone-amber"
              value={grammar.due}
              label={plural(grammar.due, 'правило ждёт повторения', 'правила ждут повторения', 'правил ждут повторения')}
            />
            <Tile icon={Layers} tone="tone-sky" value={grammar.started - grammar.known} label="в работе" />
            <Tile icon={CircleCheck} tone="tone-green" value={`${grammar.known}/${grammar.total}`} label="освоено" />
          </Tiles>
          <Card title="Тренировка на сегодня">
            <ul className="pt-list">
              <GrammarRow grammar={grammar} done={v.grammarDone} emphasis="primary" />
            </ul>
            <p className="solve-muted pt-fine">
              Каждый день — одно-два новых правила и повторение старых. Правило, в котором ошибся, вернётся в тот же день с другим
              предложением, а выученное — через несколько дней.
            </p>
          </Card>
        </>
      )}
    </>
  )
}
