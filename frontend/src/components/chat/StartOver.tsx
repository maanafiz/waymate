import { RotateCcwIcon } from "lucide-react"

import { ConfirmDialog } from "@/components/shared/ConfirmDialog"
import { cn } from "@/lib/utils"

/**
 * A quiet button at the ends of the conversation: deletes this chat, after asking, and begins an empty one.
 * It keeps its space while hidden, so nothing jumps when it appears. The left padding is the width of
 * Mate's icon, so it lines up with the cards and their buttons.
 */
export function StartOver({ visible, onConfirm }: { visible: boolean; onConfirm: () => void }) {
  return (
    <div className={cn("flex justify-center pl-9 transition-[opacity,visibility] duration-200", !visible && "invisible opacity-0")}>
      <ConfirmDialog
        trigger={
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-full px-2 py-1 type-meta font-medium text-muted-foreground transition hover:bg-accent hover:text-primary"
          >
            <RotateCcwIcon className="size-3" /> Start over
          </button>
        }
        title="Start over?"
        description="This permanently deletes the messages and any trip still being planned in this chat. Trips you started stay in History."
        confirmLabel="Delete and start over"
        onConfirm={onConfirm}
      />
    </div>
  )
}
