import { cn } from "@/lib/utils"
import { WaymateW } from "./WaymateW"

/**
 * Mate's moving W. "draw": the line draws itself, then rests, on a 5s loop.
 * "full": on one 7s loop it draws itself, hops, then sways. Both animations of "full"
 * must last equally long to stay in turn; keyframes are in index.css.
 */
export function MateIcon({ motion }: { motion: "draw" | "full" }) {
  const full = motion === "full"
  return (
    <WaymateW
      solidEnd
      className={cn("size-5", full && "motion-safe:animate-[w-hop-sway_7s_ease-in-out_infinite]")}
      lineClassName={cn(
        "motion-safe:[stroke-dasharray:100]",
        full
          ? "motion-safe:animate-[w-draw_7s_ease-in-out_infinite]"
          : "motion-safe:animate-[w-draw_5s_ease-in-out_infinite]",
      )}
    />
  )
}
