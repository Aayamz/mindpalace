import { clsx, type ClassValue } from 'clsx'
import { toast } from 'sonner'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const inr = (n: number) => '₹' + Number(n || 0).toLocaleString('en-IN')

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}_${Date.now().toString(36)}`
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function shortDate(isoOrLabel: string): string {
  if (!isoOrLabel) return '—'
  const parsed = Date.parse(isoOrLabel)
  if (Number.isNaN(parsed)) return isoOrLabel
  return new Date(parsed).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

export function shortTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return ''
  return new Date(parsed).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

export async function copyText(text: string, toastMessage?: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    if (toastMessage) toast.success(toastMessage)
    return true
  } catch {
    return false
  }
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return iso
  const diffSec = Math.floor((Date.now() - ts) / 1000)
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}
