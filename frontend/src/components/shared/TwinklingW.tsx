import { WaymateW } from "./WaymateW"

/** Mate's icon: the Waymate W with a short twinkle, then a rest, on a 3s loop (see `twinkle` in index.css). */
export function TwinklingW() {
  return (
    <WaymateW
      solidEnd
      className="size-5 motion-safe:animate-[twinkle_3s_ease-in-out_infinite]"
    />
  )
}
