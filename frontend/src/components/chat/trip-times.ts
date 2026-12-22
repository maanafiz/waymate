import type { MessagePart, TimeAnchor } from "@/domain/chat"
import { fmtClock12, formatDuration } from "@/lib/format"

type TimesPart = Extract<MessagePart, { type: "trip-times" }>
type Anchor = TimesPart["anchor"]

/** The anchor to send, or null while its time is still to choose. */
export function settled(anchor: Anchor): TimeAnchor | null {
  if (anchor.type === "leave") return anchor.at === null ? null : { type: "leave", at: anchor.at }
  return anchor.time === null ? null : { type: "arriveBy", time: anchor.time }
}

/** What the confirm message says, so the conversation shows the times in words. */
export function timesMessage(stops: TimesPart["stops"], minutes: number[], anchor: TimeAnchor): string {
  const stays = stops.map((s, i) => `${s.name} ${formatDuration(minutes[i])}`)
  const when =
    anchor.type === "arriveBy"
      ? `arrive by ${fmtClock12(anchor.time)}`
      : anchor.at === "now"
        ? "leave now"
        : `leave at ${fmtClock12(anchor.at)}`
  return `Times: ${[...stays, when].join(", ")}`
}

