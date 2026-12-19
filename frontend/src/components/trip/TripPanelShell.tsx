import type { ReactNode } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"

// TEMPORARY wrapper. Props mirror the chat thread's proposed shared Panel
// (open, onClose, title, subtitle, icon, footer): swap it in when it lands.
export function TripPanelShell({
  icon,
  title,
  subtitle,
  onClose,
  footer,
  open = true,
  children,
}: {
  icon: ReactNode
  title: string
  subtitle: string
  onClose?: () => void
  footer?: ReactNode
  open?: boolean
  children: ReactNode
}) {
  if (!open) return null
  return (
    <section className="flex w-full max-w-[26rem] flex-col gap-4 rounded-3xl border border-border bg-background/95 p-6 shadow-xl">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <div className="flex size-11 items-center justify-center rounded-full bg-secondary text-primary">
          {icon}
        </div>
        <div className="flex-1">
          <h2 className="text-2xl font-bold leading-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <Button variant="outline" size="icon" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </header>
      {children}
      {footer}
    </section>
  )
}
