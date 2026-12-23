import * as React from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'

const Command = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive>
>(({ className, ...props }, ref) => (
  <CommandPrimitive
    ref={ref}
    className={cn('flex h-full w-full flex-col overflow-hidden rounded-xl bg-surface text-ink', className)}
    {...props}
  />
))
Command.displayName = 'Command'

function CommandDialog({
  children,
  open,
  onOpenChange,
  title = 'Command palette',
  description = 'Search records and run actions.',
}: {
  children: React.ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[max(0.5rem,env(safe-area-inset-top))] w-[calc(100%-1rem)] translate-y-0 overflow-hidden border-line-strong bg-surface p-0 text-ink shadow-popover sm:top-[10vh] sm:max-w-[580px]">
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <Command>{children}</Command>
      </DialogContent>
    </Dialog>
  )
}

const CommandInput = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Input>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input>
>(({ className, ...props }, ref) => (
  <div className="flex items-center gap-2.5 border-b border-line px-3 sm:px-3.5">
    <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
    <CommandPrimitive.Input
      ref={ref}
      className={cn(
        'flex h-12 w-full bg-transparent pr-11 text-base text-ink outline-none placeholder:text-muted sm:pr-8 sm:text-[13.5px]',
        className,
      )}
      {...props}
    />
  </div>
))
CommandInput.displayName = 'CommandInput'

const CommandList = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.List
    ref={ref}
    className={cn('subtle-scrollbar max-h-[min(58dvh,420px)] overflow-y-auto overflow-x-hidden p-1.5 sm:max-h-[min(52vh,420px)]', className)}
    {...props}
  />
))
CommandList.displayName = 'CommandList'

function CommandEmpty(props: React.ComponentPropsWithoutRef<typeof CommandPrimitive.Empty>) {
  return <CommandPrimitive.Empty className="py-8 text-center text-[12.5px] text-muted" {...props} />
}

const CommandGroup = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Group>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Group>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Group ref={ref} className={cn('overflow-hidden p-1 text-ink', className)} {...props} />
))
CommandGroup.displayName = 'CommandGroup'

const CommandItem = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Item
    ref={ref}
    className={cn(
      'group relative flex min-h-11 cursor-pointer touch-manipulation select-none items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] text-ink/90 outline-none transition-colors data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-40 data-[selected=true]:bg-surface-3 data-[selected=true]:text-ink [&_svg]:size-4 [&_svg]:shrink-0 sm:min-h-0 sm:px-2.5 sm:py-2 sm:text-[12.5px]',
      className,
    )}
    {...props}
  />
))
CommandItem.displayName = 'CommandItem'

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
}
