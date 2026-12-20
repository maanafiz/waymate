import type { ChatAgent } from "./chat-agent"

/**
 * MOCK DATA: this is NOT a real agent. It ignores what you ask and always
 * returns the same canned Avalon Mall plan from the Figma design.
 * Replace with the real agent (see http-agent) once the backend exists.
 */
const todayAt = (h: number, m: number) => {
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

// The same hand-placed points as `mockRoute`, so the plan has coordinates.
const place = (label: string, lat: number, lng: number) => ({ label, lat, lng })

export const mockChatAgent: ChatAgent = {
  greeting: "Where are we going today?",
  suggestions: [
    "Take me to the Avalon Mall, stop for fuel, find a quiet coffee shop with accessible parking, and make sure I arrive before 4:30 pm.",
  ],
  async send({ signal }) {
    await new Promise((resolve) => setTimeout(resolve, 900))
    signal?.throwIfAborted()
    return {
      parts: [
        { type: "text", text: "Here's a plan that fits. (mock reply)" },
        {
          type: "trip-plan",
          request: {
            from: place("Current location", 47.5615, -52.7126),
            to: place("Avalon Mall", 47.5517, -52.7745),
            stops: [place("Fuel", 47.5601, -52.7342), place("Coffee", 47.556, -52.7531)],
            arriveBy: "16:30",
          },
          departAt: todayAt(15, 57),
        },
      ],
    }
  },
}
