import { SparklesIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/** Mate's sparkles: a short twinkle, then a rest, on a 3s loop (see `twinkle` in index.css). */
export function TwinklingSparkles({ className }: { className?: string }) {
  return (
    <SparklesIcon
      className={cn("motion-safe:animate-[twinkle_3s_ease-in-out_infinite]", className)}
    />
  )
}
