import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const ContextMenu = ContextMenuPrimitive.Root
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger
export const ContextMenuGroup = ContextMenuPrimitive.Group

export function ContextMenuContent({
  className,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Content>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        className={cn(
          'menu-pop z-[var(--z-dropdown)] min-w-[196px] overflow-hidden rounded-xl border border-line-strong bg-surface-2 p-1.5 text-ink shadow-popover',
          className,
        )}
        {...props}
      />
    </ContextMenuPrimitive.Portal>
  )
}

export function ContextMenuItem({
  className,
  destructive = false,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Item> & { destructive?: boolean }) {
  return (
    <ContextMenuPrimitive.Item
      className={cn(
        'flex min-h-10 cursor-pointer touch-manipulation select-none items-center gap-2 rounded-lg px-3 py-2.5 text-[13px] outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[12.5px]',
        destructive
          ? 'text-danger focus:bg-danger-soft focus:text-danger'
          : 'text-ink/90 focus:bg-surface-3 focus:text-ink',
        className,
      )}
      {...props}
    />
  )
}

export function ContextMenuLabel({
  className,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Label>) {
  return (
    <ContextMenuPrimitive.Label
      className={cn('px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted', className)}
      {...props}
    />
  )
}

export function ContextMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return <ContextMenuPrimitive.Separator className={cn('-mx-1 my-1 h-px bg-line', className)} {...props} />
}
