import { useRef, useState, type FormEvent } from "react"
import type { ChatMessage } from "@/domain/chat"
import { parseMessageParts } from "@/lib/message-parts"
import type { ChatAgent } from "@/services/chat-agent"

/** The Mate conversation. App owns it so the chat survives closing the panel. */
export function useChat(agent: ChatAgent) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: "greeting", role: "mate", parts: [{ type: "text", text: agent.greeting }] },
  ])
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  // True once the reply has started to appear.
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextId = useRef(0)
  const conversationId = useRef(crypto.randomUUID())
  const controller = useRef<AbortController | null>(null)
  // The message that failed, so the user can retry it without retyping.
  const failed = useRef<string | null>(null)

  /** `retry` re-sends a failed message without adding it to the conversation again. */
  async function send(text: string, retry = false) {
    const trimmed = text.trim()
    if (!trimmed || pending) return
    setError(null)
    failed.current = null
    if (!retry) {
      setDraft("")
      setMessages((m) => [
        ...m,
        { id: `u${nextId.current++}`, role: "user", parts: [{ type: "text", text: trimmed }] },
      ])
    }
    setPending(true)
    const ctl = new AbortController()
    controller.current = ctl
    const replyId = `m${nextId.current++}`
    let soFar = ""
    // The reply's bubble: added with the first text, then updated in place.
    const show = (parts: ChatMessage["parts"]) =>
      setMessages((m) => {
        const message: ChatMessage = { id: replyId, role: "mate", parts }
        return m.some((x) => x.id === replyId) ? m.map((x) => (x.id === replyId ? message : x)) : [...m, message]
      })
    try {
      const reply = await agent.send({
        conversationId: conversationId.current,
        message: trimmed,
        signal: ctl.signal,
        onText: (piece) => {
          soFar += piece
          if (!soFar.trim()) return
          setStreaming(true)
          show(parseMessageParts([{ type: "text", text: soFar }]))
        },
      })
      show(parseMessageParts(reply.parts))
    } catch {
      // Half an answer is not kept: the server did not save it either.
      setMessages((m) => m.filter((x) => x.id !== replyId))
      // A user-initiated stop is not an error.
      if (!ctl.signal.aborted) {
        failed.current = trimmed
        setError("Mate couldn't answer.")
      }
    } finally {
      controller.current = null
      setPending(false)
      setStreaming(false)
    }
  }

  function retry() {
    if (failed.current) void send(failed.current, true)
  }

  function cancel() {
    controller.current?.abort()
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void send(draft)
  }

  return { agent, messages, draft, setDraft, pending, streaming, error, send, retry, cancel, submit }
}

export type Chat = ReturnType<typeof useChat>
