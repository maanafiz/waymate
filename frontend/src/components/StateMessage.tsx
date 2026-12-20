import type { ReactNode } from "react"

import {
  Empty,
  EmptyDescription,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

/** A centered notice for a failed or empty screen: icon, title, text and an optional action. */
export function StateMessage({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <Empty role="alert">
      <EmptyMedia>{icon}</EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{body}</EmptyDescription>
      {action}
    </Empty>
  )
}
