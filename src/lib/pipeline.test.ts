import { describe, expect, it } from 'vitest'
import { isTaskLockedByApproval, linkedApprovalForTask, linkedTasksForApproval } from '@/lib/pipeline'
import type { ApprovalItem, Task } from '@/types/domain'

const approval = (id: string, status: ApprovalItem['status']): ApprovalItem => ({
  id,
  title: `Draft ${id}`,
  channel: 'email',
  draftText: 'Exact words',
  status,
  updatedAt: '2026-12-22T12:00:00.000Z',
})

const task = (id: string, approvalId?: string | null): Task => ({
  id,
  text: `Task ${id}`,
  when: 'today',
  column: 'approval',
  done: false,
  priority: 'medium',
  owner: 'aayam',
  approvalId,
})

describe('pipeline draft links', () => {
  const approvals = [approval('a1', 'pending'), approval('a2', 'approved'), approval('a3', 'sent')]

  it('finds the linked approval for a task', () => {
    expect(linkedApprovalForTask(task('t1', 'a2'), approvals)?.id).toBe('a2')
    expect(linkedApprovalForTask(task('t2', null), approvals)).toBeUndefined()
    expect(linkedApprovalForTask(task('t3', 'missing'), approvals)).toBeUndefined()
  })

  it('finds every task linked to an approval', () => {
    const tasks = [task('t1', 'a1'), task('t2', 'a2'), task('t3', 'a1'), task('t4', null)]
    expect(linkedTasksForApproval('a1', tasks).map(t => t.id)).toEqual(['t1', 't3'])
    expect(linkedTasksForApproval('a3', tasks)).toEqual([])
  })

  it('locks tasks unless the linked approval is approved or sent', () => {
    expect(isTaskLockedByApproval(undefined)).toBe(false)
    expect(isTaskLockedByApproval(approval('a1', 'pending'))).toBe(true)
    expect(isTaskLockedByApproval(approval('a4', 'rejected'))).toBe(true)
    expect(isTaskLockedByApproval(approval('a2', 'approved'))).toBe(false)
    expect(isTaskLockedByApproval(approval('a3', 'sent'))).toBe(false)
  })
})
