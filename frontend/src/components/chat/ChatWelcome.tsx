import { ArrowUpRightIcon, ClockIcon, FuelIcon, RouteIcon, type LucideIcon } from "lucide-react"

import type { ChatExample } from "@/services/chat-agent"

const ICONS: Record<ChatExample["about"], LucideIcon> = { fuel: FuelIcon, time: ClockIcon, trip: RouteIcon }

/** What an empty chat shows: the greeting, and examples that are clearly not messages. Tapping one sends it. */
export function ChatWelcome({
  greeting,
  examples,
  onPick,
}: {
  greeting: string
  examples: ChatExample[]
  onPick: (text: string) => void
}) {
  return (
    <div className="space-y-6 pt-4">
      <h3 className="text-center type-title">{greeting}</h3>
      <div className="space-y-2">
        <p className="type-meta font-medium text-muted-foreground">Try an example</p>
        {examples.map(({ about, text }) => {
          const Icon = ICONS[about]
          return (
            <button
              key={text}
              type="button"
              onClick={() => onPick(text)}
              className="flex w-full items-center gap-3 rounded-xl border border-dashed border-primary/30 px-3 py-2.5 text-left type-body transition hover:border-primary/60 hover:bg-accent/50"
            >
              <Icon className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">{text}</span>
              <ArrowUpRightIcon className="size-4 shrink-0 text-primary" />
            </button>
          )
        })}
      </div>
    </div>
  )
}
