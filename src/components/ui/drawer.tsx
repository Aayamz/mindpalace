import { Drawer as DrawerPrimitive } from 'vaul'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useMediaQuery } from '@/lib/hooks'
import { cn } from '@/lib/utils'

export function ResponsiveDrawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  className?: string
}) {
  const isMobile = useMediaQuery('(max-width: 767px)')

  return (
    <DrawerPrimitive.Root
      open={open}
      onOpenChange={onOpenChange}
      direction={isMobile ? 'bottom' : 'right'}
      shouldScaleBackground={false}
      modal
    >
      <DrawerPrimitive.Portal>
        <DrawerPrimitive.Overlay className="dialog-overlay fixed inset-0 z-[var(--z-backdrop)] bg-black/60 backdrop-blur-[2px]" />
        <DrawerPrimitive.Content
          className={cn(
            'drawer-content fixed z-[var(--z-modal)] flex flex-col border-line bg-surface text-ink shadow-popover focus:outline-none',
            isMobile
              ? 'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl border-t'
              : 'bottom-0 right-0 top-0 h-dvh w-[min(540px,94vw)] border-l',
            className,
          )}
        >
          {isMobile ? (
            <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-line-strong" />
          ) : null}
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:gap-4 sm:px-5 sm:py-4">
            <div className="min-w-0 space-y-1">
              <DrawerPrimitive.Title className="text-[16px] font-semibold tracking-[-0.02em] text-ink sm:text-[17px]">
                {title}
              </DrawerPrimitive.Title>
              {description ? (
                <DrawerPrimitive.Description className="text-[12px] leading-5 text-muted">
                  {description}
                </DrawerPrimitive.Description>
              ) : null}
            </div>
            <DrawerPrimitive.Close
              aria-label="Close panel"
              className="flex size-10 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-line bg-surface-2/60 text-muted transition-colors hover:border-line-strong hover:text-ink sm:size-8"
            >
              <X className="size-4" />
            </DrawerPrimitive.Close>
          </header>
          <div className="subtle-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          {footer ? (
            <footer className="shrink-0 border-t border-line bg-surface px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5">
              {footer}
            </footer>
          ) : null}
        </DrawerPrimitive.Content>
      </DrawerPrimitive.Portal>
    </DrawerPrimitive.Root>
  )
}
