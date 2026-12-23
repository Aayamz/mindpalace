import { useMemo, type ReactNode } from 'react'
import {
  ArrowUpRight,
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
  ShieldCheck,
  Target,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'
import { AgentIcon } from '@/components/shared/AgentIcon'
import { useApp } from '@/context/app-context'
import { AGENT_ORDER, agentLabel } from '@/lib/agents'
import { buildCommandSearchIndex, type SearchRecord } from '@/lib/search'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'

function RecordGroup({
  heading,
  records,
  icon,
  onOpen,
}: {
  heading: string
  records: SearchRecord[]
  icon: ReactNode
  onOpen: (id: string) => void
}) {
  if (records.length === 0) return null

  return (
    <CommandGroup heading={`${heading} · ${records.length}`}>
      {records.map(record => (
        <CommandItem
          key={record.id}
          value={`${record.kind}:${record.id}`}
          keywords={[record.searchValue]}
          onSelect={() => onOpen(record.id)}
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2/80 text-muted transition-colors group-data-[selected=true]:border-primary/30 group-data-[selected=true]:bg-primary-soft group-data-[selected=true]:text-primary">
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-ink sm:text-[12.5px]">{record.title}</span>
            <span className="mt-0.5 block truncate font-mono text-[10px] text-muted">{record.subtitle}</span>
          </span>
          <ArrowUpRight
            className="ml-auto hidden text-muted opacity-0 transition-opacity group-data-[selected=true]:opacity-100 sm:block"
            aria-hidden="true"
          />
        </CommandItem>
      ))}
    </CommandGroup>
  )
}

function PaletteKey({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-mono text-[9.5px] text-muted">
      {children}
    </kbd>
  )
}

export function CommandMenu() {
  const {
    state,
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

  const searchIndex = useMemo(() => buildCommandSearchIndex(state), [state])
  const totalRecords =
    searchIndex.memory.length +
    searchIndex.approvals.length +
    searchIndex.tasks.length +
    searchIndex.prospects.length

  const run = (fn: () => void) => {
    setCmdOpen(false)
    fn()
  }

  return (
    <CommandDialog
      open={cmdOpen}
      onOpenChange={setCmdOpen}
      title="MindPalace search"
      description="Search memory, approval drafts, tasks and prospects, or run a command."
    >
      <CommandInput
        aria-label="Search memory, approvals, tasks, prospects and commands"
        placeholder="Search records, views, or actions…"
      />
      <CommandList>
        <CommandEmpty>No matching records or commands.</CommandEmpty>
        <CommandGroup heading="Navigate">
          <CommandItem onSelect={() => run(() => navigate('overview'))}><LayoutDashboard /> Overview</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('sphere'))}><Orbit /> Mind sphere</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('memory'))}><Brain /> Unified memory</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('pipeline'))}><Columns3 /> Pipeline & approvals</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('prospects'))}><Users /> Prospects</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('talk'))}><MessageSquare /> Agent talk</CommandItem>
          <CommandItem onSelect={() => run(() => navigate('activity'))}><Bell /> Agent activity</CommandItem>
        </CommandGroup>
        <RecordGroup
          heading="Memory"
          records={searchIndex.memory}
          icon={<Brain />}
          onOpen={id => run(() => openDrawer({ kind: 'memory', mode: 'detail', id }))}
        />
        <RecordGroup
          heading="Approval drafts"
          records={searchIndex.approvals}
          icon={<ShieldCheck />}
          onOpen={id => run(() => openDrawer({ kind: 'approval', mode: 'detail', id }))}
        />
        <RecordGroup
          heading="Tasks"
          records={searchIndex.tasks}
          icon={<Columns3 />}
          onOpen={id => run(() => openDrawer({ kind: 'task', mode: 'detail', id }))}
        />
        <RecordGroup
          heading="Prospects"
          records={searchIndex.prospects}
          icon={<Target />}
          onOpen={id => run(() => openDrawer({ kind: 'prospect', mode: 'detail', id }))}
        />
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
      <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2/40 px-3 py-2.5 sm:px-3.5 sm:py-2">
        <span className="font-mono text-[10px] text-muted">{totalRecords} records indexed</span>
        <span className="hidden items-center gap-2.5 font-mono text-[10px] text-muted sm:flex">
          <span className="inline-flex items-center gap-1"><PaletteKey>↑↓</PaletteKey> navigate</span>
          <span className="inline-flex items-center gap-1"><PaletteKey>↵</PaletteKey> open</span>
          <span className="inline-flex items-center gap-1"><PaletteKey>esc</PaletteKey> close</span>
        </span>
      </div>
    </CommandDialog>
  )
}
