import { RotateCcwIcon } from "lucide-react"

import { ConfirmDialog } from "@/components/shared/ConfirmDialog"

/** A quiet button at the ends of the conversation: deletes this chat, after asking, and begins an empty one. */
export function StartOver({ onConfirm }: { onConfirm: () => void }) {
  return (
    <div className="flex justify-center">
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
