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
