import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { MessagePart } from "@/domain/chat"
import { TripTimesCard } from "./TripTimesCard"
import { timesMessage } from "./trip-times"

type TimesPart = Extract<MessagePart, { type: "trip-times" }>

const stops = [
  { placeId: "g2", name: "Avalon Mall", minutes: 60 },
  { placeId: "g3", name: "Irving", minutes: 240 },
]

function show(anchor: TimesPart["anchor"], parts = stops) {
  const onConfirm = vi.fn()
  render(<TripTimesCard part={{ type: "trip-times", stops: parts, anchor }} disabled={false} onConfirm={onConfirm} />)
  return onConfirm
}

const confirm = () => screen.getByRole("button", { name: "Confirm times" })

afterEach(cleanup)

describe("TripTimesCard", () => {
  it("sends the stop times and leaving now, with the times in words", () => {
    const onConfirm = show({ type: "leave", at: "now" })
    fireEvent.click(screen.getByRole("button", { name: "Less time at Avalon Mall" }))
    fireEvent.click(confirm())
    expect(onConfirm).toHaveBeenCalledWith("Times: Avalon Mall 55 min, Irving 4 h 0 min, leave now", {
      stops: [
        { placeId: "g2", minutes: 55 },
        { placeId: "g3", minutes: 240 },
      ],
      anchor: { type: "leave", at: "now" },
    })
  })

  it("keeps each stop between 0 and 4 hours", () => {
    show({ type: "leave", at: "now" }, [{ placeId: "g2", name: "Avalon Mall", minutes: 0 }, stops[1]])
    expect((screen.getByRole("button", { name: "Less time at Avalon Mall" }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: "More time at Irving" }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("shows the arrive-by time and no departure", () => {
    show({ type: "arriveBy", time: "16:30" })
    expect(screen.getByRole("button", { name: "Arrive by" }).textContent).toContain("4:30 PM")
    expect(screen.queryByRole("button", { name: "Now" })).toBeNull()
    expect((confirm() as HTMLButtonElement).disabled).toBe(false)
  })

  it("waits for a time the person still has to choose", () => {
    show({ type: "arriveBy", time: null })
    expect((confirm() as HTMLButtonElement).disabled).toBe(true)
    cleanup()

    const onConfirm = show({ type: "leave", at: null })
    expect((confirm() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "Now" }))
    fireEvent.click(confirm())
    expect(onConfirm.mock.calls[0][1].anchor).toEqual({ type: "leave", at: "now" })
  })

  it("says the times in words for the conversation", () => {
    expect(timesMessage([], [], { type: "arriveBy", time: "16:30" })).toBe("Times: arrive by 4:30 PM")
    expect(timesMessage(stops.slice(0, 1), [90], { type: "leave", at: "15:05" })).toBe("Times: Avalon Mall 1 h 30 min, leave at 3:05 PM")
  })
})
