import type { ReactNode } from "react"

import { WaymateW } from "@/components/shared/WaymateW"
import type { ChatMessage } from "@/domain/chat"

/** One speaker's turn: who is talking, then their bubbles and cards. Mate on the left, the person on the right. */
export function ChatTurn({ role, children }: { role: ChatMessage["role"]; children: ReactNode }) {
  if (role === "user") {
    return (
      <div className="flex flex-col items-end gap-1">
        <span className="type-meta font-medium text-muted-foreground">You</span>
        {children}
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <WaymateW solidEnd className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <span className="-mb-1 type-meta font-medium text-primary">Mate</span>
        {children}
      </div>
    </div>
  )
}
