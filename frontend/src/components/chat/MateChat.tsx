import { useEffect, useRef } from "react";
import { SendIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shared/Panel";
import { TwinklingSparkles } from "@/components/shared/TwinklingSparkles";
import { cn } from "@/lib/utils";
import type { Route } from "@/domain/route";
import type { TripService } from "@/services";
import { TripPlanBlock } from "./TripPlanBlock";
import type { Chat } from "./use-chat";

interface MateChatProps {
  chat: Chat;
  onClose: () => void;
  /** Finds the route for a plan Mate suggests. */
  service: TripService;
  /** Called once when a suggested plan's route is found, so the map can show it. */
  onPreview?: (route: Route) => void;
  /** Called when the user taps Start trip on a plan. */
  onStartTrip?: (route: Route) => void;
}

export function MateChat({ chat, onClose, service, onPreview, onStartTrip }: MateChatProps) {
  const {
    agent,
    messages,
    draft,
    setDraft,
    pending,
    streaming,
    error,
    send,
    retry,
    cancel,
    submit: onSubmit,
  } = chat;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, pending]);

  return (
    <Panel
      title="Mate"
      icon={<TwinklingSparkles className="size-4" />}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {!messages.some((m) => m.role === "user") && (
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
              placeholder="Ask Mate…"
              aria-label="Message Mate"
              className="h-9 min-w-0 flex-1 rounded-full bg-background px-3 type-input ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button
              type="submit"
              size="icon"
              className="size-9 rounded-full"
              aria-label="Send"
              disabled={!draft.trim() || pending}
            >
              <SendIcon />
            </Button>
          </form>
        </div>
      }
    >
      <div className="space-y-3 p-4" aria-live="polite">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn("flex flex-col gap-2", m.role === "user" && "items-end")}
          >
            {m.parts.map((part, i) =>
              part.type === "text" ? (
                <p
                  key={i}
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3 py-2 type-body",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-background ring-1 ring-border",
                  )}
                >
                  {part.text}
                </p>
              ) : (
                <div key={i} className="w-full">
                  <TripPlanBlock
                    part={part}
                    service={service}
                    onResolved={onPreview}
                    onStart={(route) => onStartTrip?.(route)}
                  />
                </div>
              ),
            )}
          </div>
        ))}
        {pending && (
          <p className="w-fit rounded-2xl bg-background px-3 py-2 type-body text-muted-foreground ring-1 ring-border">
            {streaming ? "Mate is replying…" : "Mate is thinking…"}{" "}
            <button type="button" onClick={cancel} className="font-medium text-primary underline">
              Stop
            </button>
          </p>
        )}
        {error && (
          <p role="alert" className="type-body text-destructive">
            {error}{" "}
            <button type="button" onClick={retry} className="font-medium underline">
              Try again
            </button>
          </p>
        )}
        <div ref={bottomRef} />
      </div>
    </Panel>
  );
}
