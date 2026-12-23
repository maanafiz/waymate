import { WaymateW } from "@/components/shared/WaymateW"
import { cn } from "@/lib/utils"

export type MateMood = "waiting" | "thinking" | "replied"

const DRAW = "motion-safe:[stroke-dasharray:100]"

/** Each mood's motion: on the whole W, and on its line. Keyframes are in index.css. */
const MOTION: Record<MateMood, { icon: string; line: string }> = {
  waiting: { icon: "", line: cn(DRAW, "motion-safe:animate-[w-draw_5s_ease-in-out_infinite]") },
  thinking: { icon: "motion-safe:animate-[w-hop_2s_ease-in-out_infinite]", line: "" },
  // Sways twice (3.6s), then goes back to drawing itself.
  replied: {
    icon: "motion-safe:animate-[w-sway_1.8s_ease-in-out_2]",
    line: cn(DRAW, "motion-safe:animate-[w-draw_5s_ease-in-out_3.6s_infinite]"),
  },
}

/** Mate's W in the chat title. How it moves says what Mate is doing. */
export function MateIcon({ mood }: { mood: MateMood }) {
  return <WaymateW solidEnd className={cn("size-5", MOTION[mood].icon)} lineClassName={MOTION[mood].line} />
}
