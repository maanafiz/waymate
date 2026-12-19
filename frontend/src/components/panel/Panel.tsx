import type { ReactNode } from "react"
import { XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface PanelProps {
  title: string
  subtitle?: string
  /** Shown in the round badge at the left of the header. */
  icon?: ReactNode
  onClose: () => void
  /** Pinned below the scrolling body (e.g. the chat input). */
  footer?: ReactNode
  className?: string
  children: ReactNode
}

/**
 * Shared container for Mate chat and the trip screens.
 * Desktop (md and up): floating card on the right.
 * Mobile: bottom sheet. Render it only while open; the parent owns visibility.
 */
export function Panel({
  title,
  subtitle,
  icon,
  onClose,
  footer,
  className,
  children,
}: PanelProps) {
  return (
    <section
      role="dialog"
      aria-label={title}
      className={cn(
        "fixed z-20 flex flex-col overflow-hidden bg-card text-card-foreground shadow-xl ring-1 ring-border",
        // mobile bottom sheet
        "inset-x-0 bottom-0 max-h-[85svh] min-h-[50svh] rounded-t-3xl",
        // desktop side panel
        "md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:max-h-none md:min-h-0 md:w-[400px] md:rounded-3xl",
        className
      )}
    >
      <div
        aria-hidden
        className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border md:hidden"
      />
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        {icon && (
          <div className="flex size-9 items-center justify-center rounded-full bg-primary text-brand-amber">
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm leading-tight font-semibold">
            {title}
          </h2>
          {subtitle && (
            <p className="truncate text-[11px] font-medium text-primary">
              {subtitle}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer && <div className="shrink-0 px-4 pt-2 pb-4">{footer}</div>}
    </section>
  )
}
