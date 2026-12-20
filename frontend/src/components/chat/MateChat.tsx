import { useEffect, useRef } from "react";
import { CompassIcon, SendIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shared/Panel";
import { cn } from "@/lib/utils";
import type { Route } from "@/domain/route";
import { TripCard, TripCardAction } from "@/components/trip/card/TripCard";
import { routeTitle } from "@/components/trip/card/place";
import type { Chat } from "./use-chat";

interface MateChatProps {
  chat: Chat;
  onClose: () => void;
  /** Called when the user taps Start trip on a plan. */
  onStartTrip?: (route: Route) => void;
}

export function MateChat({ chat, onClose, onStartTrip }: MateChatProps) {
  const {
    agent,
    messages,
    draft,
    setDraft,
    pending,
    error,
    send,
    submit: onSubmit,
  } = chat;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, pending]);

  return (
    <Panel
      title="Mate"
      icon={<CompassIcon className="size-4" />}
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
                  className="rounded-2xl bg-background px-3 py-1.5 text-left text-[11px] font-medium text-primary ring-1 ring-border hover:bg-muted disabled:opacity-50"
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
              className="h-9 min-w-0 flex-1 rounded-full bg-background px-3 text-sm ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        {messages.map((m) => {
          const plan = m.tripPlan;
          return (
          <div
            key={m.id}
            className={cn(
              "flex flex-col gap-2",
              m.role === "user" && "items-end",
            )}
          >
            <p
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2 text-xs",
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background ring-1 ring-border",
              )}
            >
              {m.text}
            </p>
            {plan && (
              <div className="w-full">
                <TripCard
                  title={routeTitle(plan.route.origin.label, plan.route.legs)}
                  from={plan.route.origin.label}
                  legs={plan.route.legs}
                  timing={{ kind: "scheduled", leaveAt: plan.departAt }}
                  footer={
                    <TripCardAction
                      label="Start trip"
                      onClick={() => onStartTrip?.(plan.route)}
                    />
                  }
                />
              </div>
            )}
          </div>
          );
        })}
        {pending && (
          <p className="w-fit rounded-2xl bg-background px-3 py-2 text-xs text-muted-foreground ring-1 ring-border">
            Mate is thinking…
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div ref={bottomRef} />
      </div>
    </Panel>
  );
}
