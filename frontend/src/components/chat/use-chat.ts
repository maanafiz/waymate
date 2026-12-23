import { useRef, useState, type FormEvent } from "react"
import { ApiError } from "@/api/client"
import type { ChatMessage, ChatPlace, ConfirmedTimes, PlaceChoiceAnswer } from "@/domain/chat"
import type { LatLng } from "@/lib/geo"
import { parseChatPlace, parseChatPlaces, parseMessageParts } from "@/lib/message-parts"
import type { ChatAgent } from "@/services/chat-agent"

/** The status line is one short sentence; anything longer is cut. */
const MAX_STATUS = 100

/** A turn that did not finish. */
export interface ChatFailure {
  /** What the person sent. */
  message: string
  /** Where they were going, if Mate got as far as a route there. */
  destination: ChatPlace | null
  /** Times confirmed with it, sent again on retry. */
  tripTimes?: ConfirmedTimes
  /** Places picked with it, sent again on retry. */
  placeChoices?: PlaceChoiceAnswer[]
}

const destinationOf = (e: unknown) =>
  e instanceof ApiError ? parseChatPlace((e.details as { destination?: unknown } | undefined)?.destination) : null

/** The Mate conversation. App owns it so the chat survives closing the panel. */
export function useChat(agent: ChatAgent, position: LatLng | null = null) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  // What Mate says it has been doing, oldest first, until the reply arrives.
  const [steps, setSteps] = useState<string[]>([])
  // Set when a turn fails; also what retry() sends again.
  const [error, setError] = useState<ChatFailure | null>(null)
  const nextId = useRef(0)
  const conversationId = useRef(crypto.randomUUID())
  const controller = useRef<AbortController | null>(null)
  // Places Mate has found, sent back so they can be used without searching again.
  const places = useRef<ChatPlace[]>([])

  /**
   * `retry` re-sends a failed message without adding it to the conversation again.
   * `tripTimes` goes with the message that confirms the trip times card,
   * and `placeChoices` with the one that answers the place choices card.
   */
  async function send(
    text: string,
    {
      retry = false,
      tripTimes,
      placeChoices,
    }: { retry?: boolean; tripTimes?: ConfirmedTimes; placeChoices?: PlaceChoiceAnswer[] } = {},
  ) {
    const trimmed = text.trim()
    if (!trimmed || pending) return
    setError(null)
    if (!retry) {
      setMessages((m) => [
        ...m,
        { id: `u${nextId.current++}`, role: "user", parts: [{ type: "text", text: trimmed }] },
      ])
    }
    setPending(true)
    const ctl = new AbortController()
    controller.current = ctl
    const replyId = `m${nextId.current++}`
    try {
      const reply = await agent.send({
        conversationId: conversationId.current,
        message: trimmed,
        ...(position && { location: position }),
        ...(places.current.length > 0 && { places: places.current }),
        ...(tripTimes && { tripTimes }),
        ...(placeChoices && placeChoices.length > 0 && { placeChoices }),
        signal: ctl.signal,
        onStatus: (status) => {
          const step = status.slice(0, MAX_STATUS)
          // The same step twice in a row (a retry, two searches at once) is one line.
          if (step) setSteps((s) => (s.at(-1) === step ? s : [...s, step]))
        },
      })
      // The chat may have been cleared while the answer was on its way.
      if (ctl.signal.aborted) return
      setMessages((m) => [...m, { id: replyId, role: "mate", parts: parseMessageParts(reply.parts) }])
      const found = parseChatPlaces(reply.places)
      if (found.length > 0) places.current = found
    } catch (e) {
      // A user-initiated stop is not an error.
      if (!ctl.signal.aborted) {
        setError({
          message: trimmed,
          destination: destinationOf(e),
          ...(tripTimes && { tripTimes }),
          ...(placeChoices && { placeChoices }),
        })
      }
    } finally {
      controller.current = null
      setPending(false)
      setSteps([])
    }
  }

  function retry() {
    if (error) void send(error.message, { retry: true, tripTimes: error.tripTimes, placeChoices: error.placeChoices })
  }

  function cancel() {
    controller.current?.abort()
  }

  /** A new, empty conversation. Nothing is deleted on the server. */
  function reset() {
    cancel()
    conversationId.current = crypto.randomUUID()
    places.current = []
    setMessages([])
    setDraft("")
    setError(null)
  }

  /** Deletes this conversation on the server, then starts a new one. If that fails it rejects and the chat stays. */
  async function clear() {
    cancel()
    await agent.forget(conversationId.current)
    reset()
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (pending) return
    // Only sending the draft clears it: a tapped example or place leaves typed text alone.
    setDraft("")
    void send(draft)
  }

  return { agent, messages, draft, setDraft, pending, steps, error, send, retry, cancel, submit, clear, reset }
}

export type Chat = ReturnType<typeof useChat>
