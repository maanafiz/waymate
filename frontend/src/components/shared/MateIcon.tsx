import { cn } from "@/lib/utils"
import { WaymateW } from "./WaymateW"

/**
 * Mate's moving W. "draw": the line keeps drawing itself.
 * "full": it draws itself, hops, sways and starts again. Both animations of "full"
 * must last equally long to stay in turn; keyframes are in index.css.
 */
export function MateIcon({ motion }: { motion: "draw" | "full" }) {
  const full = motion === "full"
  return (
    <WaymateW
      solidEnd
      className={cn("size-5", full && "motion-safe:animate-[w-hop-sway_4.5s_ease-in-out_infinite]")}
      lineClassName={cn(
        "motion-safe:[stroke-dasharray:100]",
        full
          ? "motion-safe:animate-[w-draw_4.5s_ease-in-out_infinite]"
          : "motion-safe:animate-[w-draw-loop_2.8s_ease-in-out_infinite]",
      )}
    />
  )
}
