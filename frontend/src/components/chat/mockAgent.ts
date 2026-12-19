import type { ChatAgent } from "./types"

/**
 * MOCK DATA: this is NOT a real agent. It ignores what you ask and always
 * returns the same canned Avalon Mall plan from the Figma design.
 * Replace with a real ChatAgent once the backend exists.
 */
export const mockAgent: ChatAgent = {
  greeting: "Where are we going today?",
  suggestions: ["Quiet coffee nearby", "Fuel on my way", "Wheelchair parking"],
  async send() {
    await new Promise((resolve) => setTimeout(resolve, 900))
    return {
      text: "Here's a plan that fits. (mock reply)",
      tripPlan: {
        destination: "Avalon Mall",
        arriveAt: "4:22 PM",
        stops: [
          { name: "Fuel", minutes: 5 },
          { name: "Coffee", minutes: 15 },
          { name: "Avalon Mall" },
        ],
      },
    }
  },
}
