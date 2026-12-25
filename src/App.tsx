import {
  BookOpen,
  Database,
  FolderOpen,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Brand } from './components/Brand'
import { QuickStartProvider } from './components/QuickStart'
import { useQuickStart } from './quickStart'
import { LessonDoc } from './lessonDoc/LessonDoc'
import { CAN_EDIT_LIBRARY, SHOW_GUIDES } from './permissions'
import { storeSidebarCollapsed, storedSidebarCollapsed } from './sidebar'
import { SyncBanners } from './components/SyncBanners'
import { SyncStatus } from './components/SyncStatus'
import { ThemeToggle } from './components/ThemeToggle'
import { Dashboard } from './pages/Dashboard'
import { DataPage } from './pages/DataPage'
import { GuideView } from './pages/GuideView'
import { MaterialFolder, Materials } from './pages/Materials'
import { SetEditor } from './pages/SetEditor'
import { SetViewer } from './pages/SetViewer'
import { StudentDetail } from './pages/StudentDetail'
import { StudentForm } from './pages/StudentForm'
import { StudentReport } from './pages/StudentReport'
import { Students } from './pages/Students'
import { VocabWords } from './pages/VocabWords'

const NAV = [
  { to: '/', label: 'Обзор', icon: LayoutDashboard, end: true },
  { to: '/students', label: 'Ученики', icon: Users },
  { to: '/materials', label: 'Материалы', icon: FolderOpen },
  { to: '/words', label: 'Словарь', icon: BookOpen },
  { to: '/data', label: 'Данные', icon: Database },
]

/** Без прав на библиотеку редактор сета открывает просмотр сета. */
function ToSetViewer() {
  const { id } = useParams()
  return <Navigate to={`/sets/${id}`} replace />
}

export default function App() {
  return (
    <HashRouter>
      <QuickStartProvider>
        <CrmLayout />
      </QuickStartProvider>
    </HashRouter>
  )
}

function CrmLayout() {
  const [collapsedPref, setCollapsedPref] = useState(storedSidebarCollapsed)
  // На документе урока панель свёрнута (больше места, меньше лишнего при показе экрана ученику).
  // Развернуть можно вручную — до ухода со страницы; сохранённая настройка панели при этом не меняется.
  const { pathname } = useLocation()
  const onLessonDoc = pathname.startsWith('/lessons/')
  const [docExpanded, setDocExpanded] = useState(false)
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    // Перешли на другую страницу — при следующем открытии документа панель снова свёрнута.
    setSeenPath(pathname)
    setDocExpanded(false)
  }
  const collapsed = onLessonDoc ? !docExpanded : collapsedPref
  const { openQuickStart } = useQuickStart()

  const toggleSidebar = () => {
    if (onLessonDoc) {
      setDocExpanded(collapsed)
      return
    }
    storeSidebarCollapsed(!collapsedPref)
    setCollapsedPref(!collapsedPref)
  }

  return (
    <div className={collapsed ? 'layout is-collapsed' : 'layout'}>
      <aside className="sidebar">
        <div className="sidebar-top">
          <Brand />
          <button
            className="icon-btn sidebar-toggle"
            onClick={toggleSidebar}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
            title={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
          >
            {collapsed ? (
              <PanelLeftOpen size={16} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={16} aria-hidden="true" />
            )}
          </button>
        </div>
        <button
          className="btn btn-soft quick-lesson"
          onClick={() => openQuickStart()}
          aria-label="Начать урок"
          title={collapsed ? 'Начать урок' : 'Выбрать ученика и открыть документ урока'}
        >
          <Play size={15} aria-hidden="true" />
          <span>Начать урок</span>
        </button>
        <div className="nav-label">Рабочее пространство</div>
        <nav className="nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} aria-label={label} title={collapsed ? label : undefined}>
              <Icon size={16} strokeWidth={2} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <ThemeToggle />
          <SyncStatus />
        </div>
      </aside>
      <main className="main">
        <SyncBanners />
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/students" element={<Students />} />
          <Route path="/students/new" element={<StudentForm />} />
          <Route path="/students/:id" element={<StudentDetail />} />
          <Route path="/students/:id/edit" element={<StudentForm />} />
          <Route path="/students/:id/report" element={<StudentReport />} />
          <Route path="/students/:id/:tab" element={<StudentDetail />} />
          <Route path="/materials" element={<Materials />} />
          <Route
            path="/materials/guides/:id"
            element={SHOW_GUIDES ? <GuideView /> : <Navigate to="/materials" replace />}
          />
          <Route path="/materials/:folder" element={<MaterialFolder />} />
          <Route path="/sets/new" element={CAN_EDIT_LIBRARY ? <SetEditor /> : <Navigate to="/materials" replace />} />
          <Route path="/sets/:id" element={<SetViewer />} />
          <Route path="/sets/:id/edit" element={CAN_EDIT_LIBRARY ? <SetEditor /> : <ToSetViewer />} />
          <Route path="/lessons/:id" element={<LessonDoc />} />
          <Route path="/words" element={<VocabWords />} />
          <Route path="/data" element={<DataPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
