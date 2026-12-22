import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ToolProgress } from "./ToolProgress"

afterEach(cleanup)

describe("ToolProgress", () => {
  it("says Mate is thinking before the first step", () => {
    render(<ToolProgress steps={[]} streaming={false} />)
    expect(screen.getByText("Thinking…")).toBeTruthy()
  })

  it("words finished steps as done and the current one as running", () => {
    render(<ToolProgress steps={["Searching for places…", "Working out the trip…"]} streaming={false} />)
    expect(screen.getByText("Searched for places")).toBeTruthy()
    expect(screen.getByText("Working out the trip…")).toBeTruthy()
  })

  it("shows nothing while the reply is being written", () => {
    render(<ToolProgress steps={[]} streaming />)
    expect(screen.queryByRole("list")).toBeNull()
  })
})
