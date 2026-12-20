import * as React from "react"

import { cn } from "@/lib/utils"

/** The amber pill used for distances and arrival times. */
function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-accent px-2.5 py-1 type-meta font-semibold text-amber-900",
        className
      )}
      {...props}
    />
  )
}

export { Badge }
