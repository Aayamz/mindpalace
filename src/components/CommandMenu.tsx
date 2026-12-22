import {
  Bell,
  Brain,
  Columns3,
  Download,
  LayoutDashboard,
  MessageSquare,
  Orbit,
  Plus,
  Radio,
  RefreshCw,
  Settings2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'
import { AgentIcon } from '@/components/shared/AgentIcon'
import { useApp } from '@/context/app-context'
import { AGENT_ORDER, agentLabel } from '@/lib/agents'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'

export function CommandMenu() {
  const {
    cmdOpen,
    setCmdOpen,
    navigate,
    openSphereForAgent,
    openDrawer,
    checkPresence,
    syncMemory,
    exportMemoryPacket,
    exportJson,
  } = useApp()

  const run = (fn: () => void) => {
    setCmdOpen(false)
    fn()
  }

  return (
    <CommandDialog open={cmdOpen} onOpenChange={setCmdOpen}>
      <CommandInput placeholder="Jump to view, action, or record…" />
      <CommandList>
        <CommandEmpty>No matching commands.</CommandEmpty>
        <CommandGroup heading="Navigate">
          <CommandItem onSelect={() => run(() => navigate('overview'))}><LayoutDashboard /> Overview</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('sphere'))}><Orbit /> Mind sphere</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('memory'))}><Brain /> Unified memory</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('pipeline'))}><Columns3 /> Pipeline & approvals</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('prospects'))}><Users /> Prospects</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('talk'))}><MessageSquare /> Agent talk</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('activity'))}><Bell /> Agent activity</CommandItem>
        </CommandGroup>
        <CommandGroup heading="Agents in Mind Sphere">
          {AGENT_ORDER.map(id => (
            <CommandItem key={id} onSelect={() => run(() => openSphereForAgent(id))}>
              <AgentIcon id={id} /> Focus {agentLabel(id)} in Mind Sphere
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Create">
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'memory', mode: 'new' }))}><Plus /> New memory entry</CommandItem>
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'approval', mode: 'new' }))}><Plus /> New approval draft</CommandItem>
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'task', mode: 'new' }))}><Plus /> New task</CommandItem>
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'prospect', mode: 'new' }))}><Plus /> New prospect</CommandItem>
        </CommandGroup>
        <CommandGroup heading="Hub & Data">
          <CommandItem onSelect={() => run(() => void syncMemory())}><RefreshCw /> Sync unified memory</CommandItem>
          <CommandItem onSelect={() => run(() => void checkPresence())}><Radio /> Check agent presence</CommandItem>
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'hub', mode: 'edit' }))}><Settings2 /> Hub settings</CommandItem>
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'hub', mode: 'edit' }))}><UserPlus /> Connect an agent</CommandItem>
          <CommandItem onSelect={() => run(() => openDrawer({ kind: 'money', mode: 'edit' }))}><Wallet /> Edit revenue targets</CommandItem>
          <CommandItem onSelect={() => run(exportMemoryPacket)}><Download /> Export memory packet</CommandItem>
          <CommandItem onSelect={() => run(exportJson)}><Download /> Export full backup JSON</CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
