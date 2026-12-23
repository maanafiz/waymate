import { useEffect, useRef, useState } from "react";
import { RouteIcon, SendIcon, SquareIcon } from "lucide-react";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Panel } from "@/components/shared/Panel";
import { cn } from "@/lib/utils";
import type { Route, RoutePoint } from "@/domain/route";
import type { TripService } from "@/services";
import { ChatTurn } from "./ChatTurn";
import { MateIcon, type MateMood } from "./MateIcon";
import { PlaceChoices } from "./PlaceChoices";
import { ToolProgress } from "./ToolProgress";
import { TripPlanBlock } from "./TripPlanBlock";
import { TripTimesCard } from "./TripTimesCard";
import type { Chat, ChatFailure } from "./use-chat";

interface MateChatProps {
  chat: Chat;
  onClose: () => void;
  /** Finds the route for a plan Mate suggests. */
  service: TripService;
  /** Called once when a suggested plan's route is found, so the map can show it. */
  onPreview?: (route: Route) => void;
  /** Called when the user taps Start trip on a plan. */
  onStartTrip?: (route: Route, from: RoutePoint | null, tripId?: string) => void;
  /** Called when the user gives up on a failed turn and opens the form instead. */
  onFallback?: (failure: ChatFailure) => void;
}

export function MateChat({ chat, onClose, service, onPreview, onStartTrip, onFallback }: MateChatProps) {
  const {
    agent,
    messages,
    draft,
    setDraft,
    pending,
    streaming,
    steps,
    error,
    send,
    retry,
    cancel,
    submit: onSubmit,
    clear,
  } = chat;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, pending, error]);

  const talked = messages.some((m) => m.role === "user");

  async function clearChat() {
    try {
      await clear();
    } catch {
      toast.error("Couldn't clear the chat. Try again.");
    }
  }

  const last = messages.at(-1);
  // Once part of the answer is showing, later steps belong to that same turn.
  const replying = last?.role === "mate";
  // A reply that was already here when the panel opened is not news.
  const [seenId] = useState(last?.id);
  const working = pending && (!streaming || steps.length > 0);
  const mood: MateMood = working ? "thinking" : replying && last.id !== seenId ? "replied" : "waiting";
  const progress = <ToolProgress steps={steps} streaming={streaming} />;

  return (
    <Panel
      title="Mate"
      icon={<MateIcon mood={mood} />}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {talked && (
            <div className="flex justify-end">
              <ConfirmDialog
                trigger={<DeleteButton size="lg" label="Clear chat" className="rounded-xl" />}
                title="Clear this chat?"
                description="This permanently deletes the messages and any trip still being planned in this chat. Trips you started stay in History."
                confirmLabel="Clear chat"
                onConfirm={() => void clearChat()}
              />
            </div>
          )}
          {!talked && (
            <div className="flex flex-wrap gap-1.5">
              {agent.suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={pending}
                  onClick={() => void send(s)}
                  className="rounded-2xl bg-background px-3 py-1.5 text-left type-meta font-medium text-primary ring-1 ring-border hover:bg-muted disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={onSubmit} className="flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Message Mate…"
              aria-label="Message Mate"
              className="h-9 min-w-0 flex-1 rounded-full bg-background px-3 type-input ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {/* Keys keep these two separate elements, so a tap on Stop can never submit the form. */}
            {pending ? (
              <Button key="stop" type="button" size="icon" className="size-9 rounded-full" aria-label="Stop" onClick={cancel}>
                <SquareIcon className="fill-current" />
              </Button>
            ) : (
              <Button
                key="send"
                type="submit"
                size="icon"
                className="size-9 rounded-full"
                aria-label="Send"
                disabled={!draft.trim()}
              >
                <SendIcon />
              </Button>
            )}
          </form>
        </div>
      }
    >
      <div className="space-y-3 p-4" aria-live="polite">
        {messages.map((m) => (
          <ChatTurn key={m.id} role={m.role}>
            {m.parts.map((part, i) =>
              part.type === "text" ? (
                <p
                  key={i}
                  className={cn(
                    "rounded-2xl px-3 py-2 type-body whitespace-pre-wrap",
                    m.role === "user"
                      ? "max-w-[85%] rounded-tr-sm bg-primary text-primary-foreground"
                      : "max-w-full rounded-tl-sm bg-primary/10",
                  )}
                >
                  {part.text}
                </p>
              ) : (
                <div key={i} className="w-full">
                  {part.type === "place-choices" ? (
                    <PlaceChoices
                      part={part}
                      disabled={pending}
                      onPick={(text, placeChoices) => void send(text, { placeChoices })}
                    />
                  ) : part.type === "trip-times" ? (
                    <TripTimesCard
                      part={part}
                      disabled={pending}
                      onConfirm={(text, tripTimes) => void send(text, { tripTimes })}
                    />
                  ) : (
                    <TripPlanBlock
                      part={part}
                      service={service}
                      onResolved={onPreview}
                      onStart={(route, from, tripId) => onStartTrip?.(route, from, tripId)}
                    />
                  )}
                </div>
              ),
            )}
            {pending && replying && m === last && progress}
          </ChatTurn>
        ))}
        {pending && !replying && <ChatTurn role="mate">{progress}</ChatTurn>}
        {error && (
          <ChatTurn role="mate">
            <p role="alert" className="type-body text-destructive">
              Mate couldn't answer.{" "}
              <button type="button" onClick={retry} className="font-medium underline">
                Try again
              </button>
            </p>
            <Button variant="outline" size="lg" className="rounded-xl" onClick={() => onFallback?.(error)}>
              <RouteIcon /> Open Add Trip
            </Button>
          </ChatTurn>
        )}
        <div ref={bottomRef} />
      </div>
    </Panel>
  );
}
