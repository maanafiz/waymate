import { useEffect, useRef, useState, type FormEvent } from "react"
import { SendIcon, SparklesIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Panel } from "@/components/panel/Panel"
import { cn } from "@/lib/utils"
import type { Route } from "@/lib/route"
import { TripPlanCard } from "./TripPlanCard"
import { mockAgent } from "./mockAgent"
import type { ChatAgent, ChatMessage } from "./types"

interface MateChatProps {
  onClose: () => void
  agent?: ChatAgent
  /** Called when Mate suggests a plan, so the main map can draw its route. */
  onRoute?: (route: Route) => void
  /** Called when the user taps Start trip on a plan. */
  onStartTrip?: (route: Route) => void
}

export function MateChat({
  onClose,
  agent = mockAgent,
  onRoute,
  onStartTrip,
}: MateChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: "greeting", role: "mate", text: agent.greeting },
  ])
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const nextId = useRef(0)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" })
  }, [messages, pending])

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || pending) return
    setError(null)
    setDraft("")
    setMessages((m) => [
      ...m,
      { id: `u${nextId.current++}`, role: "user", text: trimmed },
    ])
    setPending(true)
    try {
      const reply = await agent.send(trimmed)
      if (reply.tripPlan) onRoute?.(reply.tripPlan.route)
      setMessages((m) => [
        ...m,
        { id: `m${nextId.current++}`, role: "mate", ...reply },
      ])
    } catch {
      setError("Mate couldn't answer. Try again.")
    } finally {
      setPending(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void send(draft)
  }

  return (
    <Panel
      title="Mate"
      subtitle="AI trip planner"
      icon={<SparklesIcon className="size-4" />}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {agent.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={pending}
                onClick={() => void send(s)}
                className="rounded-full bg-background px-2.5 py-1 text-[11px] font-medium text-primary ring-1 ring-border hover:bg-muted disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit} className="flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask Mate…"
              aria-label="Message Mate"
              className="h-9 min-w-0 flex-1 rounded-full bg-background px-3 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button
              type="submit"
              size="icon"
              className="size-9 rounded-full"
              aria-label="Send"
              disabled={!draft.trim() || pending}
            >
              <SendIcon />
            </Button>
          </form>
        </div>
      }
    >
      <div className="space-y-3 p-4" aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn("flex flex-col gap-2", m.role === "user" && "items-end")}
          >
            <p
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2 text-xs",
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background ring-1 ring-border"
              )}
            >
              {m.text}
            </p>
            {m.tripPlan && (
              <div className="w-full">
                <TripPlanCard
                  plan={m.tripPlan}
                  onStartTrip={(plan) => onStartTrip?.(plan.route)}
                />
              </div>
            )}
          </div>
        ))}
        {pending && (
          <p className="w-fit rounded-2xl bg-background px-3 py-2 text-xs text-muted-foreground ring-1 ring-border">
            Mate is thinking…
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div ref={bottomRef} />
      </div>
    </Panel>
  )
}
