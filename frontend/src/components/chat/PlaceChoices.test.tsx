import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { PlaceQuestion } from "@/domain/chat"
import { PlaceChoices } from "./PlaceChoices"

const place = (placeId: string, name: string, distanceM: number | null = null) => ({
  placeId,
  name,
  address: `${name} Rd`,
  lat: 47.5,
  lng: -52.7,
  distanceM,
})
const start: PlaceQuestion = {
  id: "start",
  slot: "start",
  question: "Which Signal Hill?",
  places: [place("h1", "Signal Hill", 1500), place("h2", "Signal Hill Rd")],
}
const destination: PlaceQuestion = {
  id: "destination",
  slot: "destination",
  question: "Which Avalon Mall?",
  places: [place("m1", "Avalon Mall"), place("m2", "Avalon Mall Parking")],
}

function show(questions: PlaceQuestion[], disabled = false) {
  const onPick = vi.fn()
  render(<PlaceChoices part={{ type: "place-choices", questions, source: "google" }} disabled={disabled} onPick={onPick} />)
  return onPick
}
/** The place's button, by its name alone ("Signal Hill" is not "Signal Hill Rd"). */
const tap = (name: string) =>
  fireEvent.click(screen.getByText(name, { selector: "span.font-medium" }).closest("button") ?? screen.getByText("no such place"))

afterEach(cleanup)

describe("PlaceChoices", () => {
  it("asks one question at a time and sends every pick with the last tap", () => {
    const onPick = show([start, destination])
    expect(screen.getByText("Start · 1 of 2")).toBeTruthy()
    expect(screen.getByText("1.5 km · Signal Hill Rd", { exact: false })).toBeTruthy()
    tap("Signal Hill")
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.getByText("Destination · 2 of 2")).toBeTruthy()
    tap("Avalon Mall")
    expect(onPick).toHaveBeenCalledWith("Start: Signal Hill · Destination: Avalon Mall", [
      { slot: "start", placeId: "h1" },
      { slot: "destination", placeId: "m1" },
    ])
    // Sent: nothing more to tap.
    expect(screen.getAllByRole("button").every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
    expect(screen.getByText("Results from Google Maps")).toBeTruthy()
  })

  it("goes back to change an earlier pick", () => {
    const onPick = show([start, destination])
    tap("Signal Hill Rd")
    fireEvent.click(screen.getByRole("button", { name: "Back" }))
    expect(screen.getByText("Which Signal Hill?")).toBeTruthy()
    tap("Signal Hill")
    tap("Avalon Mall Parking")
    expect(onPick).toHaveBeenCalledWith("Start: Signal Hill · Destination: Avalon Mall Parking", [
      { slot: "start", placeId: "h1" },
      { slot: "destination", placeId: "m2" },
    ])
  })

  it("sends a single question at once, with no step count or Back", () => {
    const onPick = show([{ id: "stop-0", slot: "stop", stopIndex: 0, question: "Which gas station?", places: [place("f1", "Irving")] }])
    expect(screen.queryByText(/of 1/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull()
    tap("Irving")
    expect(onPick).toHaveBeenCalledWith("Stop: Irving", [{ slot: "stop", stopIndex: 0, placeId: "f1" }])
  })

  it("names stops by their position when there are several", () => {
    const stop = (stopIndex: number, name: string): PlaceQuestion => ({
      id: `stop-${stopIndex}`,
      slot: "stop",
      stopIndex,
      question: "Which?",
      places: [place(`s${stopIndex}`, name)],
    })
    const onPick = show([stop(0, "Irving"), stop(1, "Tim Hortons")])
    tap("Irving")
    tap("Tim Hortons")
    expect(onPick.mock.calls[0][0]).toBe("Stop 1: Irving · Stop 2: Tim Hortons")
  })

  const type = (words: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Something else" }))
    fireEvent.change(screen.getByRole("textbox"), { target: { value: words } })
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
  }

  it("takes a typed answer for one question and moves to the next", () => {
    const onPick = show([start, destination])
    type("  my house  ")
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.getByText("Which Avalon Mall?")).toBeTruthy()
    expect(screen.queryByRole("textbox")).toBeNull()
    tap("Avalon Mall")
    expect(onPick).toHaveBeenCalledWith("Start: my house · Destination: Avalon Mall", [{ slot: "destination", placeId: "m1" }])
  })

  it("sends a single question's typed answer as it is", () => {
    const onPick = show([start])
    type("the one by the harbour")
    expect(onPick).toHaveBeenCalledWith("the one by the harbour", undefined)
  })

  it("keeps the places tappable while typing, and takes no empty answer", () => {
    show([start, destination])
    fireEvent.click(screen.getByRole("button", { name: "Something else" }))
    expect((screen.getByRole("button", { name: "Done" }) as HTMLButtonElement).disabled).toBe(true)
    tap("Signal Hill")
    expect(screen.getByText("Which Avalon Mall?")).toBeTruthy()
  })

  it("opens the box for a question to type, and sends the answer labelled with the picks", () => {
    const time: PlaceQuestion = { id: "time", about: "time", question: "What time must you arrive?", places: [] }
    const where: PlaceQuestion = { id: "start", slot: "start", about: "start", question: "Where are you starting from?", places: [] }
    const onPick = show([where, destination, time])
    expect(screen.getByText("Start · 1 of 3")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Something else" })).toBeNull()
    fireEvent.change(screen.getByRole("textbox", { name: "Where are you starting from?" }), { target: { value: "25 Wadland Crescent" } })
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    tap("Avalon Mall")
    expect(screen.getByText("Time · 3 of 3")).toBeTruthy()
    expect(screen.getByPlaceholderText("Type the time…")).toBeTruthy()
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "5:30 pm" } })
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    expect(onPick).toHaveBeenCalledWith("Start: 25 Wadland Crescent · Destination: Avalon Mall · Time: 5:30 pm", [{ slot: "destination", placeId: "m1" }])
  })

  it("labels the answer to a single question to type", () => {
    const onPick = show([{ id: "start", slot: "start", about: "start", question: "Where are you starting from?", places: [] }])
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "home" } })
    fireEvent.click(screen.getByRole("button", { name: "Done" }))
    expect(onPick).toHaveBeenCalledWith("Start: home", [])
  })

  it("sends an older card's pick as words only", () => {
    const onPick = show([{ id: "place", question: "Which one?", places: [place("m1", "Avalon Mall")] }])
    tap("Avalon Mall")
    expect(onPick).toHaveBeenCalledWith("Avalon Mall, Avalon Mall Rd", undefined)
  })

  it("cannot be tapped while Mate is answering", () => {
    const onPick = show([start, destination], true)
    tap("Signal Hill")
    expect(onPick).not.toHaveBeenCalled()
  })
})
