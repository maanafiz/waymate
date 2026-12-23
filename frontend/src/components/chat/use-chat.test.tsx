import { act, renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { ApiError } from "@/api/client"
import type { ChatAgent } from "@/services"
import { useChat } from "./use-chat"

const reply = { parts: [{ type: "text" as const, text: "hi there" }] }

function agentWith(send: ChatAgent["send"]): ChatAgent {
  return { greeting: "Hello", suggestions: [], send, forget: vi.fn().mockResolvedValue(undefined) }
}

describe("useChat", () => {
  it("starts with the greeting and adds the user message and the reply", async () => {
    const send = vi.fn().mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))
    expect(result.current.messages).toHaveLength(1)

    await act(() => result.current.send("  take me home  "))
    expect(result.current.messages.map((m) => m.role)).toEqual(["mate", "user", "mate"])
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ message: "take me home" }))
    expect(result.current.pending).toBe(false)
  })

  it("clear() deletes this conversation and starts a new one", async () => {
    const send = vi.fn().mockResolvedValue(reply)
    const agent = agentWith(send)
    const { result } = renderHook(() => useChat(agent))
    await act(() => result.current.send("one"))
    await act(() => result.current.clear())
    expect(result.current.messages).toHaveLength(1)
    await act(() => result.current.send("two"))
    const [first, second] = send.mock.calls.map(([input]) => input.conversationId)
    expect(agent.forget).toHaveBeenCalledWith(first)
    expect(second).not.toBe(first)
  })

  it("keeps the chat when the server could not delete it", async () => {
    const agent = { ...agentWith(vi.fn().mockResolvedValue(reply)), forget: vi.fn().mockRejectedValue(new Error("down")) }
    const { result } = renderHook(() => useChat(agent))
    await act(() => result.current.send("one"))
    await act(() => expect(result.current.clear()).rejects.toThrow("down"))
    expect(result.current.messages).toHaveLength(3)
  })

  it("uses one conversation id for the whole conversation", async () => {
    const send = vi.fn().mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))
    await act(() => result.current.send("one"))
    await act(() => result.current.send("two"))
    const ids = send.mock.calls.map(([input]) => input.conversationId)
    expect(ids[0]).toBeTruthy()
    expect(ids[0]).toBe(ids[1])
  })

  it("keeps the failed message so retry() re-sends it without duplicating it", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))

    await act(() => result.current.send("plan a trip"))
    expect(result.current.error).toBeTruthy()
    expect(result.current.messages.filter((m) => m.role === "user")).toHaveLength(1)

    await act(async () => result.current.retry())
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][0].message).toBe("plan a trip")
    expect(result.current.error).toBeNull()
    expect(result.current.messages.filter((m) => m.role === "user")).toHaveLength(1)
    expect(result.current.messages.at(-1)?.role).toBe("mate")
  })

  it("grows one bubble as text arrives, then shows the final reply", async () => {
    let onText!: (t: string) => void
    let resolve!: (r: typeof reply) => void
    const send = vi.fn().mockImplementation((input: { onText: (t: string) => void }) => {
      onText = input.onText
      return new Promise<typeof reply>((r) => (resolve = r))
    })
    const { result } = renderHook(() => useChat(agentWith(send)))

    act(() => void result.current.send("hello"))
    act(() => onText("hi "))
    act(() => onText("th"))
    expect(result.current.streaming).toBe(true)
    expect(result.current.messages).toHaveLength(3)
    expect(result.current.messages.at(-1)?.parts[0]).toEqual({ type: "text", text: "hi th" })

    await act(async () => resolve(reply))
    expect(result.current.messages).toHaveLength(3)
    expect(result.current.messages.at(-1)?.parts[0]).toEqual({ type: "text", text: "hi there" })
    expect(result.current.streaming).toBe(false)
  })

  it("removes half a reply when the stream fails", async () => {
    const send = vi.fn().mockImplementation(async ({ onText }: { onText: (t: string) => void }) => {
      onText("half")
      throw new Error("cut")
    })
    const { result } = renderHook(() => useChat(agentWith(send)))

    await act(() => result.current.send("hello"))
    expect(result.current.messages.map((m) => m.role)).toEqual(["mate", "user"])
    expect(result.current.error).toBeTruthy()
  })

  it("does not send a second message while one is pending", async () => {
    let resolve!: (r: typeof reply) => void
    const send = vi.fn().mockImplementation(() => new Promise<typeof reply>((r) => (resolve = r)))
    const { result } = renderHook(() => useChat(agentWith(send)))

    act(() => void result.current.send("first"))
    await waitFor(() => expect(result.current.pending).toBe(true))
    await act(() => result.current.send("second"))
    expect(send).toHaveBeenCalledTimes(1)

    await act(async () => resolve(reply))
    await waitFor(() => expect(result.current.pending).toBe(false))
  })

  it("aborts on cancel() without showing an error", async () => {
    const send = vi.fn().mockImplementation(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("x", "AbortError")))),
    )
    const { result } = renderHook(() => useChat(agentWith(send)))

    act(() => void result.current.send("hello"))
    await waitFor(() => expect(result.current.pending).toBe(true))
    act(() => result.current.cancel())
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.error).toBeNull()
  })

  it("replaces a malformed agent reply with plain text", async () => {
    const send = vi.fn().mockResolvedValue({ parts: [{ type: "script", src: "evil" }] })
    const { result } = renderHook(() => useChat(agentWith(send)))
    await act(() => result.current.send("hi"))
    const last = result.current.messages.at(-1)
    expect(last?.parts).toHaveLength(1)
    expect(last?.parts[0].type).toBe("text")
  })

  it("shows what Mate is doing until text arrives", async () => {
    let input!: Parameters<ChatAgent["send"]>[0]
    let resolve!: (r: typeof reply) => void
    const send = vi.fn().mockImplementation((i: Parameters<ChatAgent["send"]>[0]) => {
      input = i
      return new Promise<typeof reply>((r) => (resolve = r))
    })
    const { result } = renderHook(() => useChat(agentWith(send)))

    act(() => void result.current.send("hello"))
    act(() => input.onStatus?.("Searching for places…"))
    act(() => input.onStatus?.("Searching for places…"))
    act(() => input.onStatus?.("Working out the trip…"))
    expect(result.current.steps).toEqual(["Searching for places…", "Working out the trip…"])
    act(() => input.onText?.("Found"))
    expect(result.current.steps).toEqual([])
    act(() => input.onStatus?.("x".repeat(500)))
    expect(result.current.steps[0]).toHaveLength(100)
    await act(async () => resolve(reply))
    expect(result.current.steps).toEqual([])
  })

  it("sends the current location, and none without a fix", async () => {
    const send = vi.fn().mockResolvedValue(reply)
    const here = { lat: 47.5, lng: -52.7 }
    const { result, rerender } = renderHook(({ at }) => useChat(agentWith(send), at), {
      initialProps: { at: null as typeof here | null },
    })
    await act(() => result.current.send("one"))
    expect(send.mock.calls[0][0]).not.toHaveProperty("location")
    rerender({ at: here })
    await act(() => result.current.send("two"))
    expect(send.mock.calls[1][0].location).toEqual(here)
  })

  it("sends back the places found, and keeps them through a stop and a retry", async () => {
    const places = [{ placeId: "p", name: "Mall", address: "1 Rd", lat: 47.5, lng: -52.7 }]
    const send = vi
      .fn()
      .mockResolvedValueOnce({ ...reply, places })
      .mockImplementationOnce(
        ({ signal }: { signal: AbortSignal }) =>
          new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("x", "AbortError")))),
      )
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))

    await act(() => result.current.send("one"))
    expect(send.mock.calls[0][0]).not.toHaveProperty("places")
    act(() => void result.current.send("two"))
    await act(async () => result.current.cancel())
    await waitFor(() => expect(result.current.pending).toBe(false))
    await act(() => result.current.send("three"))
    await act(async () => result.current.retry())
    await act(() => result.current.send("four"))
    expect(send.mock.calls.slice(1).map(([input]) => input.places)).toEqual([places, places, places, places])
  })

  it("keeps the failed message and the destination for the form", async () => {
    const destination = { placeId: "p", name: "Mall", address: "1 Rd", lat: 47.5, lng: -52.7 }
    const send = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(0, "x", "INTERNAL", { destination }))
      .mockRejectedValueOnce(new ApiError(503, "x", "CHAT_UNAVAILABLE"))
      .mockRejectedValueOnce(new ApiError(0, "x", "INTERNAL", { destination: { name: "half" } }))
    const { result } = renderHook(() => useChat(agentWith(send)))

    await act(() => result.current.send("go"))
    expect(result.current.error).toEqual({ message: "go", destination })
    await act(() => result.current.send("again"))
    expect(result.current.error).toEqual({ message: "again", destination: null })
    await act(() => result.current.send("more"))
    expect(result.current.error).toEqual({ message: "more", destination: null })
  })

  it("leaves typed text alone when a message is sent some other way than the input", async () => {
    const send = vi.fn().mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))
    act(() => result.current.setDraft("half typed"))
    await act(() => result.current.send("Avalon Mall, 48 Kenmount Rd"))
    expect(result.current.draft).toBe("half typed")
    await act(async () => result.current.submit({ preventDefault() {} } as Parameters<typeof result.current.submit>[0]))
    expect(result.current.draft).toBe("")
    expect(send.mock.calls[1][0].message).toBe("half typed")
  })

  it("sends the confirmed trip times with that message only, and again on retry", async () => {
    const tripTimes = { stops: [{ placeId: "g2", minutes: 45 }], anchor: { type: "leave" as const, at: "now" } }
    const send = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))

    await act(() => result.current.send("Times: Avalon Mall 45 min, leave now", { tripTimes }))
    expect(send.mock.calls[0][0].tripTimes).toEqual(tripTimes)
    await act(async () => result.current.retry())
    expect(send.mock.calls[1][0].tripTimes).toEqual(tripTimes)
    expect(result.current.messages.filter((m) => m.role === "user")).toHaveLength(1)
    await act(() => result.current.send("thanks"))
    expect(send.mock.calls[2][0]).not.toHaveProperty("tripTimes")
  })

  it("sends the place picks with that message only, and again on retry", async () => {
    const placeChoices = [{ slot: "start" as const, placeId: "g1" }, { slot: "destination" as const, placeId: "g2" }]
    const send = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(reply)
    const { result } = renderHook(() => useChat(agentWith(send)))

    await act(() => result.current.send("Start: Signal Hill · Destination: Avalon Mall", { placeChoices }))
    expect(send.mock.calls[0][0].placeChoices).toEqual(placeChoices)
    await act(async () => result.current.retry())
    expect(send.mock.calls[1][0].placeChoices).toEqual(placeChoices)
    await act(() => result.current.send("thanks"))
    expect(send.mock.calls[2][0]).not.toHaveProperty("placeChoices")
  })
})
