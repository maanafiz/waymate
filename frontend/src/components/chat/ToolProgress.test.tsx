import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ToolProgress } from "./ToolProgress"

afterEach(cleanup)

describe("ToolProgress", () => {
  it("says Mate is thinking before the first step", () => {
    render(<ToolProgress steps={[]} streaming={false} onStop={vi.fn()} />)
    expect(screen.getByText("Thinking…")).toBeTruthy()
  })

  it("words finished steps as done and the current one as running", () => {
    render(<ToolProgress steps={["Searching for places…", "Working out the trip…"]} streaming={false} onStop={vi.fn()} />)
    expect(screen.getByText("Searched for places")).toBeTruthy()
    expect(screen.getByText("Working out the trip…")).toBeTruthy()
  })

  it("leaves only Stop while the reply is being written", () => {
    const onStop = vi.fn()
    render(<ToolProgress steps={[]} streaming onStop={onStop} />)
    expect(screen.queryByRole("list")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(onStop).toHaveBeenCalled()
  })
})
