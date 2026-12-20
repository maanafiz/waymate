import * as React from "react"
import { Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"

type Props = Omit<React.ComponentProps<typeof Button>, "variant" | "size" | "children"> & {
  size?: "icon-xl" | "icon-round" | "lg"
  /** "x" for removing a row from an unsaved form; "trash" for deleting saved data. */
  icon?: "trash" | "x"
  /** Text next to the icon (use with size="lg"). */
  label?: string
}

// The one delete control for the whole app: a thin wrapper over Button's
// "destructive" variant that picks the icon and size.
export function DeleteButton({ size = "icon-xl", icon = "trash", label, ...props }: Props) {
  const Icon = icon === "x" ? X : Trash2
  return (
    <Button variant="destructive" size={size} {...props}>
      <Icon className={size === "icon-round" ? "size-3.5" : "size-4"} />
      {label}
    </Button>
  )
}
