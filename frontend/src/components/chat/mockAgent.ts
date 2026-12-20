import { mockRoute } from "@/lib/mockRoute"
import type { ChatAgent } from "./types"
/**
 * MOCK DATA: this is NOT a real agent. It ignores what you ask and always
 * returns the same canned Avalon Mall plan from the Figma design.
 * Replace with a real ChatAgent once the backend exists.
 */
const todayAt = (h: number, m: number) => {
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d
}

export const mockAgent: ChatAgent = {
  greeting: "Where are we going today?",
  suggestions: [
    "Take me to the Avalon Mall, stop for fuel, find a quiet coffee shop with accessible parking, and make sure I arrive before 4:30 pm.",
  ],
  async send() {
    await new Promise((resolve) => setTimeout(resolve, 900))
    return {
      text: "Here's a plan that fits. (mock reply)",
      tripPlan: {
        destination: "Avalon Mall",
        departAt: todayAt(15, 57),
        route: mockRoute,
      },
    }
  },
}
