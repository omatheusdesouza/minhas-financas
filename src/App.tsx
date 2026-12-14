import { App as CapApp } from '@capacitor/app'
import { Fragment, lazy, Suspense, useEffect, useState } from 'react'
import { HashRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { AskClaude } from './components/AskClaude'
import { Icon } from './components/Icon'
import { TermsGate } from './components/Legal'
import { PaySheet } from './components/PaySheet'
import { ShortcutsSheet, Sidebar } from './components/Sidebar'
import { TxEditor } from './components/TxEditor'
import { useNav } from './components/useNav'
import { api } from './lib/api'
import { LEGAL_VERSION } from './lib/legal'
import { initNotifications, syncReminders } from './lib/notify'
import { shortcutFor } from './lib/shortcuts'
import { setValuesHidden, valuesHidden } from './lib/format'
import type { User } from './lib/backend'
import { Auth } from './screens/Auth'
import { Bills } from './screens/Bills'
import { FamilyScreen } from './screens/Family'
import { GoalDetailScreen, GoalsScreen } from './screens/Goals'
import { Home } from './screens/Home'
import { ImportScreen } from './screens/Import'
import { Onboarding } from './screens/Onboarding'
import { Reports } from './screens/Reports'
import { ReserveDetailScreen, ReservesScreen } from './screens/Reserves'
import { CategoriesScreen, PaymentMethodsScreen, ProfileScreen, Settings } from './screens/Settings'
import { Transactions } from './screens/Transactions'
import { CustomizeScreen } from './screens/Customize'
import { CashScreen } from './screens/Cash'
import { LockProvider } from './lockContext'
import { AppProvider, useApp } from './store'

// Painel do gestor: carregado só quando aberto (quase ninguém usa)
const AdminScreen = lazy(() => import('./screens/Admin'))

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [recovering, setRecovering] = useState(false)
  // sem internet não dá para registrar o aceite: libera nesta sessão e pede de novo na próxima
  const [termsSkipped, setTermsSkipped] = useState(false)

  useEffect(() => {
    api.getUser().then(setUser).catch(() => setUser(null))
    return api.onAuthChange((u, event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setUser(u)
    })
  }, [])

  if (user === undefined) return <div className="splash"><div className="spinner" /></div>
  if (!user || recovering) return <Auth recovering={recovering} onRecoveryStart={() => setRecovering(true)} onRecovered={() => setRecovering(false)} />

  if (user.termsVersion !== LEGAL_VERSION && !termsSkipped) return <TermsGate user={user} onSkip={() => setTermsSkipped(true)} />

  return (
    <AppProvider user={user} onboarding={<Onboarding />}>
      <LockProvider>
        <HashRouter>
          <Shell />
        </HashRouter>
      </LockProvider>
    </AppProvider>
  )
}

function Shell() {
  const { editor, openEditor, closeEditor, payTarget, closePay, version, bump, canEdit } = useApp()
  const navigate = useNavigate()
  const [help, setHelp] = useState(false)
  const [hidden, setHidden] = useState(valuesHidden())
  const { tabs, shortcuts, activeTab } = useNav()

  // Lembretes: abrir a tela certa ao tocar na notificação
  useEffect(() => {
    initNotifications((route) => navigate(route)).catch(() => {})
  }, [navigate])

  // Recalcula a agenda depois de qualquer mudança (pagar, editar, excluir...)
  useEffect(() => {
    const t = setTimeout(() => { syncReminders().catch(() => {}) }, 1200)
    return () => clearTimeout(t)
  }, [version])

  // Ao voltar para o app: atualiza os dados (e, com eles, a agenda)
  useEffect(() => {
    const h = CapApp.addListener('resume', () => {
      bump()
      api.sync?.().catch(() => {})
    })
    return () => { h.then((x) => x.remove()).catch(() => {}) }
  }, [bump])

  // Atalhos de teclado (computador)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const action = shortcutFor({
        key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey,
        targetTag: el?.tagName, targetEditable: el?.isContentEditable,
        dialogOpen: !!document.querySelector('.sheet-backdrop'),
      }, shortcuts)
      if (!action) return
      e.preventDefault()
      if (action.type === 'new') { if (canEdit) openEditor() }
      else if (action.type === 'help') setHelp(true)
      else if (action.type === 'go') navigate(action.to)
      else {
        navigate('/lancamentos')
        setTimeout(() => document.querySelector<HTMLInputElement>('.search input')?.focus(), 50)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate, openEditor, canEdit, shortcuts])

  return (
    <div className="app">
      <Sidebar onHelp={() => setHelp(true)} />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/lancamentos" element={<Transactions />} />
          <Route path="/lancamentos/importar" element={<ImportScreen />} />
          <Route path="/contas" element={<Bills />} />
          <Route path="/relatorios" element={<Reports />} />
          <Route path="/ajustes" element={<Settings />} />
          <Route path="/ajustes/categorias" element={<CategoriesScreen />} />
          <Route path="/ajustes/pagamentos" element={<PaymentMethodsScreen />} />
          <Route path="/ajustes/perfil" element={<ProfileScreen />} />
          <Route path="/ajustes/familia" element={<FamilyScreen />} />
          <Route path="/ajustes/personalizar" element={<CustomizeScreen />} />
          <Route path="/metas" element={<GoalsScreen />} />
          <Route path="/metas/:id" element={<GoalDetailScreen />} />
          <Route path="/reservas" element={<ReservesScreen />} />
          <Route path="/reservas/:id" element={<ReserveDetailScreen />} />
          <Route path="/caixa" element={<CashScreen />} />
          <Route path="/gestor" element={<Suspense fallback={<div className="screen"><div className="spinner" /></div>}><AdminScreen /></Suspense>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <nav className="tabbar" aria-label="Navegação principal">
        {tabs.map((t, i) => (
          <Fragment key={t.id}>
            {i === 2 && (canEdit
              ? <button className="fab" onClick={() => openEditor()} aria-label="Novo lançamento"><Icon name="plus" size={28} /></button>
              : <span className="fab-off" aria-hidden="true" />)}
            <Link to={t.to} className={activeTab === t.id ? 'active' : ''} aria-current={activeTab === t.id ? 'page' : undefined}>
              <Icon name={t.icon} /><span>{t.short}</span>
            </Link>
          </Fragment>
        ))}
      </nav>

      <button
        className="eye-toggle"
        onClick={() => { const next = !hidden; setValuesHidden(next); setHidden(next); bump() }}
        aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
        aria-pressed={hidden}
        title={hidden ? 'Mostrar valores' : 'Ocultar valores'}
      >
        {hidden ? (
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" /><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" /><line x1="2" x2="22" y1="2" y2="22" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
        )}
      </button>
      <AskClaude />
      {help && <ShortcutsSheet items={shortcuts} onClose={() => setHelp(false)} />}
      {payTarget && <PaySheet key={payTarget.id} tx={payTarget} onClose={closePay} />}
      {editor && <TxEditor key={editor.tx?.id ?? 'new'} initial={editor.tx} initialMode={editor.mode} onClose={closeEditor} />}
    </div>
  )
}
