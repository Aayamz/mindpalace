import type { ApprovalItem, Task } from '@/types/domain'

export function linkedApprovalForTask(
  task: Pick<Task, 'approvalId'>,
  approvals: readonly ApprovalItem[],
): ApprovalItem | undefined {
  if (!task.approvalId) return undefined
  return approvals.find(item => item.id === task.approvalId)
}

export function linkedTasksForApproval(approvalId: string, tasks: readonly Task[]): Task[] {
  return tasks.filter(task => task.approvalId === approvalId)
}

export function isTaskLockedByApproval(approval: Pick<ApprovalItem, 'status'> | undefined): boolean {
  return Boolean(approval && approval.status !== 'approved' && approval.status !== 'sent')
}
