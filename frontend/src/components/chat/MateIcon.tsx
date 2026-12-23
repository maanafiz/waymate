import { WaymateW } from "@/components/shared/WaymateW"

/**
 * Mate's W in the chat title. On one 7s loop it draws itself, hops, then sways.
 * Both animations must last equally long to stay in turn; keyframes are in index.css.
 */
export function MateIcon() {
  return (
    <WaymateW
      solidEnd
      className="size-5 motion-safe:animate-[w-hop-sway_7s_ease-in-out_infinite]"
      lineClassName="motion-safe:[stroke-dasharray:100] motion-safe:animate-[w-draw_7s_ease-in-out_infinite]"
    />
  )
}
