import { Toaster } from 'sonner'
import { CommandMenu } from '@/components/CommandMenu'
import { EntityDrawer } from '@/components/EntityDrawer'
import { ActivityPage } from '@/pages/ActivityPage'
import { AppShell } from '@/components/layout/AppShell'
import { AppProvider, useApp } from '@/context/app-context'
import { MemoryPage } from '@/pages/MemoryPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { PipelinePage } from '@/pages/PipelinePage'
import { ProspectsPage } from '@/pages/ProspectsPage'
import { SpherePage } from '@/pages/SpherePage'
import { TalkPage } from '@/pages/TalkPage'

function MindPalaceShell() {
  const { view } = useApp()

  return (
    <AppShell>
      {view === 'overview' && <OverviewPage />}
      {view === 'sphere' && <SpherePage />}
      {view === 'memory' && <MemoryPage />}
      {view === 'pipeline' && <PipelinePage />}
      {view === 'prospects' && <ProspectsPage />}
      {view === 'talk' && <TalkPage />}
      {view === 'activity' && <ActivityPage />}
      <EntityDrawer />
      <CommandMenu />
    </AppShell>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Toaster theme="dark" position="bottom-right" richColors />
      <MindPalaceShell />
    </AppProvider>
  )
}
