import type { ReactNode } from "react"
import { ArrowLeftIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface PanelProps {
  title: string
  subtitle?: string
  /** Shown in the round badge at the left of the header. */
  icon?: ReactNode
  onClose: () => void
  /** When set, a back arrow replaces the round badge (for a screen inside the panel). */
  onBack?: () => void
  /** Accessible name of the back arrow. */
  backLabel?: string
  /** Pinned below the scrolling body (e.g. the chat input). */
  footer?: ReactNode
  /** Desktop side. Trip screens sit on the left, Mate chat on the right. */
  side?: "left" | "right"
  className?: string
  children: ReactNode
}

/**
 * Shared container for Mate chat and the trip screens.
 * Desktop (md and up): floating card on the chosen side (right by default).
 * On the left it sits higher, so the Google logo stays visible.
 * Mobile: bottom sheet. Render it only while open; the parent owns visibility.
 */
export function Panel({
  title,
  subtitle,
  icon,
  onClose,
  onBack,
  backLabel = "Back",
  footer,
  side = "right",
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
        "inset-x-0 bottom-0 max-h-[70svh] rounded-t-3xl",
        // desktop side panel
        "md:inset-x-auto md:w-[380px] md:rounded-3xl",
        side === "left"
          ? "md:left-4 md:bottom-10 md:max-h-[min(560px,calc(100svh-3.5rem))]"
          : "md:right-4 md:bottom-4 md:max-h-[min(560px,calc(100svh-2rem))]",
        className
      )}
    >
      <div
        aria-hidden
        className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border md:hidden"
      />
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        {onBack ? (
          <Button
            variant="ghost"
            size="icon-lg"
            className="-ml-2 rounded-full text-primary"
            aria-label={backLabel}
            onClick={onBack}
          >
            <ArrowLeftIcon />
          </Button>
        ) : icon && (
          <div className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate type-heading">
            {title}
          </h2>
          {subtitle && (
            <p className="truncate type-meta font-medium text-primary">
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
