import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { RouteIcon, SendIcon, SquareIcon } from "lucide-react";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MateIcon } from "@/components/shared/MateIcon";
import { Panel } from "@/components/shared/Panel";
import { useScrollEnd } from "@/hooks/use-scroll-end";
import { cn } from "@/lib/utils";
import type { Route, RoutePoint } from "@/domain/route";
import type { TripService } from "@/services";
import { ChatTurn } from "./ChatTurn";
import { ChatWelcome } from "./ChatWelcome";
import { PlaceChoices } from "./PlaceChoices";
import { MAX_MESSAGE } from "./place-choices";
import { StartOver } from "./StartOver";
import { ToolProgress } from "./ToolProgress";
import { TripPlanBlock } from "./TripPlanBlock";
import type { Chat, ChatFailure } from "./use-chat";

interface MateChatProps {
  chat: Chat;
  onClose: () => void;
  /** Finds the route for a plan Mate suggests. */
  service: TripService;
  /** Called once when a suggested plan's route is found, so the map can show it. */
  onPreview?: (route: Route) => void;
  /** Called once "Start over" has deleted the chat, so the map can drop its route too. */
  onCleared?: () => void;
  /** Called when the user taps Start trip on a plan. */
  onStartTrip?: (route: Route, from: RoutePoint | null, tripId?: string) => void;
  /** Called when the user gives up on a failed turn and opens the form instead. */
  onFallback?: (failure: ChatFailure) => void;
}

export function MateChat({ chat, onClose, service, onPreview, onCleared, onStartTrip, onFallback }: MateChatProps) {
  const {
    agent,
    messages,
    draft,
    setDraft,
    pending,
    steps,
    error,
    send,
    retry,
    cancel,
    submit: onSubmit,
    clear,
  } = chat;
  const bottomRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const { overflows, hit } = useScrollEnd(contentRef, messages);

  const talked = messages.length > 0;

  useEffect(() => {
    // An empty chat stays at the top, so the greeting is seen first.
    if (talked) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [talked, messages, pending, error, overflows]);

  // The message box grows with its text. Its max height makes it scroll after 5 lines.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [draft]);

  /** Enter sends and Shift+Enter adds a line. While a keyboard suggestion is open, Enter only picks it. */
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }

  async function startOver() {
    try {
      await clear();
    } catch {
      toast.error("Couldn't start over. Try again.");
      return;
    }
    onCleared?.();
  }

  return (
    <Panel
      title="Mate"
      icon={<MateIcon motion="draw" />}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          <form onSubmit={onSubmit} className="flex items-end gap-2">
            <textarea
              ref={boxRef}
              rows={1}
              value={draft}
              maxLength={MAX_MESSAGE}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Message Mate…"
              aria-label="Message Mate"
              className="max-h-[calc(5lh+14px)] min-h-9 min-w-0 flex-1 resize-none rounded-[18px] bg-background px-3 py-[7px] type-input ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
      <div ref={contentRef} className="space-y-3 p-4" aria-live="polite">
        {!talked && (
          <ChatWelcome greeting={agent.greeting} examples={agent.examples} onPick={(text) => void send(text)} />
        )}
        {talked && overflows && <StartOver visible={!pending && hit === "top"} onConfirm={() => void startOver()} />}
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
          </ChatTurn>
        ))}
        {pending && (
          <ChatTurn role="mate">
            <ToolProgress steps={steps} />
          </ChatTurn>
        )}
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
        {talked && <StartOver visible={!pending && hit === "bottom"} onConfirm={() => void startOver()} />}
        <div ref={bottomRef} />
      </div>
    </Panel>
  );
}
