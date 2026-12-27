import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { TripService } from "@/services"
import { MateChat } from "./MateChat"
import type { Chat } from "./use-chat"

/** An open chat with one message, and "Start over" pressed and confirmed. */
function startOver(clear: Chat["clear"]) {
  const onCleared = vi.fn()
  const chat = {
    agent: { greeting: "Hello", examples: [] },
    messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "Take me to the mall" }] }],
    draft: "",
    pending: false,
    steps: [],
    error: null,
    clear,
  } as unknown as Chat
  render(<MateChat chat={chat} onClose={vi.fn()} service={{} as TripService} onCleared={onCleared} />)
  fireEvent.click(screen.getByRole("button", { name: "Start over", hidden: true }))
  fireEvent.click(screen.getByRole("button", { name: "Delete and start over" }))
  return onCleared
}

beforeAll(() => {
  // jsdom has neither, and the chat uses both to scroll.
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(cleanup)

describe("MateChat: Start over", () => {
  it("clears the map once the chat is deleted", async () => {
    const onCleared = startOver(vi.fn().mockResolvedValue(undefined))
    await waitFor(() => expect(onCleared).toHaveBeenCalledOnce())
  })

  it("keeps the route when the chat could not be deleted", async () => {
    const clear = vi.fn().mockRejectedValue(new Error("down"))
    const onCleared = startOver(clear)
    await waitFor(() => expect(clear).toHaveBeenCalledOnce())
    await Promise.resolve()
    expect(onCleared).not.toHaveBeenCalled()
  })
})

describe("MateChat: the message box", () => {
  function box(draft: string) {
    const submit = vi.fn((e: { preventDefault(): void }) => e.preventDefault())
    const chat = { agent: { greeting: "Hello", examples: [] }, messages: [], draft, pending: false, steps: [], error: null, submit } as unknown as Chat
    render(<MateChat chat={chat} onClose={vi.fn()} service={{} as TripService} />)
    return { submit, input: screen.getByRole("textbox", { name: "Message Mate" }) }
  }

  it("sends on Enter, without adding a line", () => {
    const { submit, input } = box("Avalon Mall")
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false)
    expect(submit).toHaveBeenCalledOnce()
  })

  it("adds a line on Shift+Enter, without sending", () => {
    const { submit, input } = box("Avalon Mall\nstop for gas")
    expect(fireEvent.keyDown(input, { key: "Enter", shiftKey: true })).toBe(true)
    expect(submit).not.toHaveBeenCalled()
    expect(input).toHaveProperty("value", "Avalon Mall\nstop for gas")
  })

  it("does not send while Enter picks a keyboard suggestion", () => {
    const { submit, input } = box("আভালন")
    fireEvent.keyDown(input, { key: "Enter", isComposing: true })
    expect(submit).not.toHaveBeenCalled()
  })
})
