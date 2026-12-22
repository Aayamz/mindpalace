import type { ReactNode } from 'react'
import {
  Archive,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { useApp } from '@/context/app-context'
import { copyText } from '@/lib/utils'
import type { ApprovalItem, MemoryEntry, Prospect, Task } from '@/types/domain'

type ContextEntity =
  | { kind: 'memory'; item: MemoryEntry }
  | { kind: 'approval'; item: ApprovalItem }
  | { kind: 'task'; item: Task }
  | { kind: 'prospect'; item: Prospect }

export function EntityContextMenu({
  entity,
  children,
}: {
  entity: ContextEntity
  children: ReactNode
}) {
  const {
    openDrawer,
    upsertMemory,
    setMemoryStatus,
    deleteMemory,
    approveDraft,
    rejectDraft,
    markApprovalSent,
    deleteApproval,
    moveTaskColumn,
    toggleTask,
    deleteTask,
    deleteProspect,
  } = useApp()

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {entity.kind === 'memory' && (
          <>
            <ContextMenuLabel>Memory · {entity.item.source}</ContextMenuLabel>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'memory', mode: 'detail', id: entity.item.id })}>
              <ExternalLink className="size-3.5" /> Inspect entry
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'memory', mode: 'edit', id: entity.item.id })}>
              <Edit3 className="size-3.5" /> Edit entry
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void copyText(entity.item.text, 'Memory text copied')}>
              <Copy className="size-3.5" /> Copy text
            </ContextMenuItem>
            <ContextMenuSeparator />
            {entity.item.scope !== 'global' && (
              <ContextMenuItem
                onSelect={() =>
                  upsertMemory({ ...entity.item, scope: 'global', trust: 'verified' })
                }
              >
                <ArrowUpRight className="size-3.5" /> Promote to global
              </ContextMenuItem>
            )}
            {entity.item.trust !== 'verified' && (
              <ContextMenuItem onSelect={() => upsertMemory({ ...entity.item, trust: 'verified' })}>
                <ShieldCheck className="size-3.5" /> Mark verified
              </ContextMenuItem>
            )}
            {entity.item.status !== 'active' && (
              <ContextMenuItem onSelect={() => setMemoryStatus(entity.item.id, 'active')}>
                <RotateCcw className="size-3.5" /> Restore active
              </ContextMenuItem>
            )}
            {entity.item.status === 'active' && (
              <ContextMenuItem onSelect={() => setMemoryStatus(entity.item.id, 'archived')}>
                <Archive className="size-3.5" /> Archive entry
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem destructive onSelect={() => deleteMemory(entity.item.id)}>
              <Trash2 className="size-3.5" /> Delete (undoable)
            </ContextMenuItem>
          </>
        )}

        {entity.kind === 'approval' && (
          <>
            <ContextMenuLabel>Approval · {entity.item.channel}</ContextMenuLabel>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'approval', mode: 'detail', id: entity.item.id })}>
              <ExternalLink className="size-3.5" /> Review exact wording
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'approval', mode: 'edit', id: entity.item.id })}>
              <Edit3 className="size-3.5" /> Edit draft
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => void copyText(entity.item.draftText, 'Exact draft copied')}>
              <Copy className="size-3.5" /> Copy exact draft
            </ContextMenuItem>
            <ContextMenuSeparator />
            {entity.item.status !== 'approved' && entity.item.status !== 'sent' && (
              <ContextMenuItem onSelect={() => approveDraft(entity.item.id)}>
                <CheckCircle2 className="size-3.5" /> Approve exact words
              </ContextMenuItem>
            )}
            {entity.item.status === 'approved' && (
              <ContextMenuItem onSelect={() => markApprovalSent(entity.item.id)}>
                <ArrowUpRight className="size-3.5" /> Mark sent
              </ContextMenuItem>
            )}
            {entity.item.status === 'pending' && (
              <ContextMenuItem onSelect={() => rejectDraft(entity.item.id)}>
                <XCircle className="size-3.5" /> Request edits
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem destructive onSelect={() => deleteApproval(entity.item.id)}>
              <Trash2 className="size-3.5" /> Delete draft
            </ContextMenuItem>
          </>
        )}

        {entity.kind === 'task' && (
          <>
            <ContextMenuLabel>Task · {entity.item.column}</ContextMenuLabel>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'task', mode: 'detail', id: entity.item.id })}>
              <ExternalLink className="size-3.5" /> Open task
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'task', mode: 'edit', id: entity.item.id })}>
              <Edit3 className="size-3.5" /> Edit task
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => toggleTask(entity.item.id)}>
              <CheckCircle2 className="size-3.5" /> {entity.item.done ? 'Reopen task' : 'Mark done'}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => moveTaskColumn(entity.item.id, 'queued')}>
              Move → Queued
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => moveTaskColumn(entity.item.id, 'approval')}>
              Move → Needs Approval
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => moveTaskColumn(entity.item.id, 'active')}>
              Move → Active
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => moveTaskColumn(entity.item.id, 'done')}>
              Move → Done
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem destructive onSelect={() => deleteTask(entity.item.id)}>
              <Trash2 className="size-3.5" /> Delete task
            </ContextMenuItem>
          </>
        )}

        {entity.kind === 'prospect' && (
          <>
            <ContextMenuLabel>Prospect · {entity.item.offer}</ContextMenuLabel>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'prospect', mode: 'detail', id: entity.item.id })}>
              <ExternalLink className="size-3.5" /> Inspect prospect
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => openDrawer({ kind: 'prospect', mode: 'edit', id: entity.item.id })}>
              <Edit3 className="size-3.5" /> Edit prospect
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() =>
                void copyText(`${entity.item.name} (${entity.item.tag}) — ${entity.item.offer}`, 'Prospect copied')
              }
            >
              <Copy className="size-3.5" /> Copy summary
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem destructive onSelect={() => deleteProspect(entity.item.id)}>
              <Trash2 className="size-3.5" /> Remove prospect
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
