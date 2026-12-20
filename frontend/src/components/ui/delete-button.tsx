import * as React from "react"
import { Trash2, X } from "lucide-react"
import { cn } from "cn"

// The one delete control for the whole app. Soft red at rest, fills solid
// red on hover, darkens when pressed.
const base =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 bg-red-50 font-semibold text-red-600 outline-none transition duration-150 hover:scale-105 hover:bg-red-600 hover:text-white active:scale-95 active:bg-red-700 active:text-white focus-visible:ring-3 focus-visible:ring-red-500/40"

const sizes = {
  icon: "size-11 rounded-full",
  small: "size-8 rounded-full",
  label: "h-11 rounded-2xl px-4 text-sm",
}

type Props = Omit<React.ComponentProps<"button">, "children"> & {
  size?: keyof typeof sizes
  /** "x" for removing a row from an unsaved form; "trash" for deleting saved data. */
  icon?: "trash" | "x"
  /** Text shown next to the icon (use with size="label"). */
  label?: string
}

export function DeleteButton({ size = "icon", icon = "trash", label, className, type = "button", ...props }: Props) {
  const Icon = icon === "x" ? X : Trash2
  return (
    <button type={type} className={cn(base, sizes[size], className)} {...props}>
      <Icon className={size === "small" ? "size-3.5" : "size-4"} />
      {label}
    </button>
  )
}
