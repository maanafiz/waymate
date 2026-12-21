import { describe, expect, it } from "vitest"
import { guessDestination } from "./destination-guess"

describe("guessDestination", () => {
  it.each([
    ["Take me to the Avalon Mall, stop for fuel, and arrive before 4:30 pm.", "Avalon Mall"],
    ["go to Costco and get fuel", "Costco"],
    ["Please drive to the airport then home", "airport"],
    ["navigate to Signal Hill before 5", "Signal Hill"],
    ["I need to go to Walmart by 6.", "Walmart"],
    ["Take me to St. John's Airport. Then we'll see", "St. John's Airport"],
    ["take me to 48 Kenmount Rd. as fast as you can", "48 Kenmount Rd. as fast as you can"],
    ["drive to Bywater Cafe", "Bywater Cafe"],
  ])("reads the place in %j", (message, expected) => {
    expect(guessDestination(message)).toBe(expected)
  })

  it("uses the whole message when no phrase names a place", () => {
    expect(guessDestination("  Avalon Mall, 48 Kenmount Rd  ")).toBe("Avalon Mall, 48 Kenmount Rd")
    expect(guessDestination("take me to , please")).toBe("take me to , please")
    expect(guessDestination("a".repeat(900))).toHaveLength(200)
  })
})
