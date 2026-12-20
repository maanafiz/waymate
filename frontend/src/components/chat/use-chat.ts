import { useRef, useState, type FormEvent } from "react"
import type { Route } from "@/domain/route"
import type { ChatAgent, ChatMessage } from "./types"

/**
 * The Mate conversation. App owns it so the chat survives closing the panel.
 * `onRoute` is called when Mate suggests a plan, so the main map can draw it.
 */
export function useChat(agent: ChatAgent, onRoute?: (route: Route) => void) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: "greeting", role: "mate", text: agent.greeting },
  ])
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextId = useRef(0)

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || pending) return
    setError(null)
    setDraft("")
    setMessages((m) => [...m, { id: `u${nextId.current++}`, role: "user", text: trimmed }])
    setPending(true)
    try {
      const reply = await agent.send(trimmed)
      if (reply.tripPlan) onRoute?.(reply.tripPlan.route)
      setMessages((m) => [...m, { id: `m${nextId.current++}`, role: "mate", ...reply }])
    } catch {
      setError("Mate couldn't answer. Try again.")
    } finally {
      setPending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(draft)
  }

  return { agent, messages, draft, setDraft, pending, error, send, submit }
}

export type Chat = ReturnType<typeof useChat>
