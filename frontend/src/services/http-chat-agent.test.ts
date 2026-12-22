import { afterEach, describe, expect, it, vi } from "vitest"
import { httpChatAgent } from "./http-chat-agent"

/** A fake server answer that arrives in the given network chunks. */
const stream = (chunks: string[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk))
        c.close()
      },
    }),
  )

const answer = (chunks: string[]) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(stream(chunks)))
const send = (onText?: (t: string) => void) => httpChatAgent.send({ conversationId: "c", message: "hi", onText })

afterEach(() => vi.unstubAllGlobals())

describe("httpChatAgent", () => {
  it("hands over the pieces and returns the final reply, however the network splits them", async () => {
    answer(['event: delta\ndata: {"text":"Whi', 'ch "}\n\nevent: delta\ndata: {"text":"mall?"}\n', '\nevent: done\ndata: {"parts":[]}\n\n'])
    const pieces: string[] = []
    await expect(send((t) => pieces.push(t))).resolves.toEqual({ parts: [] })
    expect(pieces).toEqual(["Which ", "mall?"])
  })

  it("rejects on an error event", async () => {
    answer(['event: error\ndata: {"code":"PROVIDER_TIMEOUT","message":"too slow"}\n\n'])
    await expect(send()).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" })
  })

  it("rejects when the answer stops before it is done", async () => {
    answer(['event: delta\ndata: {"text":"Whi"}\n\n'])
    await expect(send()).rejects.toMatchObject({ code: "NETWORK" })
  })
})

describe("httpChatAgent: what it sends and reads", () => {
  const done = 'event: done\ndata: {"parts":[]}\n\n'
  const sent = () => JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)

  it("sends the local time, and the location and places only when there are some", async () => {
    answer([done])
    await httpChatAgent.send({ conversationId: "c", message: "hi" })
    expect(Object.keys(sent()).sort()).toEqual(["conversationId", "message", "now"])
    expect(sent().now).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/)

    answer([done])
    const location = { lat: 47.5, lng: -52.7 }
    const places = [{ placeId: "p", name: "Mall", address: "1 Rd", lat: 47.5, lng: -52.7 }]
    await httpChatAgent.send({ conversationId: "c", message: "hi", location, places: [] })
    expect(sent()).toMatchObject({ location })
    expect(sent().places).toBeUndefined()

    answer([done])
    await httpChatAgent.send({ conversationId: "c", message: "hi", places })
    expect(sent().places).toEqual(places)
  })

  it("sends the place picks only when there are some", async () => {
    const places = [{ placeId: "p", name: "Mall", address: "1 Rd", lat: 47.5, lng: -52.7 }]
    const placeChoices = [{ slot: "destination" as const, placeId: "p" }]
    answer([done])
    await httpChatAgent.send({ conversationId: "c", message: "Destination: Mall", places, placeChoices })
    expect(sent().placeChoices).toEqual(placeChoices)

    answer([done])
    await httpChatAgent.send({ conversationId: "c", message: "hi", places, placeChoices: [] })
    expect(sent().placeChoices).toBeUndefined()
  })

  it("hands over status lines apart from the reply's text", async () => {
    answer(['event: status\ndata: {"text":"Searching for places…"}\n\nevent: status\ndata: {"text":5}\n\n', done])
    const onStatus = vi.fn()
    const onText = vi.fn()
    await httpChatAgent.send({ conversationId: "c", message: "hi", onStatus, onText })
    expect(onStatus.mock.calls).toEqual([["Searching for places…"]])
    expect(onText).not.toHaveBeenCalled()
  })

  it("keeps the destination that came with an error", async () => {
    answer(['event: error\ndata: {"code":"INTERNAL","message":"x","destination":{"name":"Mall"}}\n\n'])
    await expect(send()).rejects.toMatchObject({ details: { destination: { name: "Mall" } } })
  })
})
