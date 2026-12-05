import { CheckCircle } from "@phosphor-icons/react";
import { inputStateOf, parsePageSpec } from "@broccoli/web-sdk/pages";
import { type Ref, useEffect, useRef, useState } from "react";

import { t } from "@/i18n";

import { PageView } from "./PageView";
import {
  givePublicResult,
  type PublicMove,
  type PublicScreenRun,
  type PublicStart,
} from "./publicScreenRunApi";

type Props = { moduleId: string; processKey: string; start: PublicStart };

/**
 * A public process for a visitor who has not signed in, from the screen run its link's load
 * opened: shows the open visit's page and gives it the page's result, until the run ends. It reads
 * nothing else: no session, no records, no people.
 */
export function PublicProcessPage({ moduleId, processKey, start }: Props) {
  const [session, setSession] = useState<Session>(() =>
    start.outcome === "opened"
      ? {
          state: "open",
          visitorToken: start.visitorToken,
          screenRun: start.screenRun,
          failure: null,
        }
      : { state: "refused", status: start.status },
  );
  const [sending, setSending] = useState(false);
  // Bots fill every field they find; people never see this one.
  const honeypot = useRef<HTMLInputElement>(null);
  const failureMessage = useRef<HTMLParagraphElement>(null);
  const failed = session.state === "open" && session.failure !== null;
  useEffect(() => {
    // Send is disabled while sending, which drops focus to the page's start; a refusal moves it to why.
    if (failed && !sending && document.activeElement === document.body) {
      failureMessage.current?.focus();
    }
  }, [failed, sending]);

  if (session.state === "refused") return <Failure status={session.status} />;
  if (session.state === "sent") return <Sent />;
  const { visitorToken, screenRun, failure } = session;
  const { page } = screenRun;

  const giveResult = (result: string, state: unknown) => {
    if (sending) return;
    setSending(true);
    const given = { visitorToken, screenRunId: screenRun.id, visit: page.visit, result };
    // The server reads only the page's inputs; what earlier steps returned stays here.
    const { spec } = parsePageSpec(page.spec);
    const inputs = spec ? inputStateOf(spec, state) : {};
    void givePublicResult({ moduleId, processKey }, given, inputs, honeypot.current?.value ?? "")
      .catch((): PublicMove => ({ outcome: "refused", status: 0 }))
      .then((move) => setSession(next(session, move)))
      .finally(() => setSending(false));
  };
  return (
    // Disabled while a result is on its way, so a second press cannot answer the same visit.
    <fieldset disabled={sending} className="flex min-w-0 flex-col gap-4">
      {failure !== null && <Failure status={failure} ref={failureMessage} />}
      <PageView
        key={page.visit}
        spec={page.spec}
        state={page.state}
        focusHeading={page.visit > 1}
        onResult={giveResult}
        ids={{ moduleId, processKey, stepKey: page.stepKey }}
      />
      <input
        ref={honeypot}
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute -left-[9999px] size-px opacity-0"
      />
    </fieldset>
  );
}

/** Where the visitor is: refused the run, on a page, or done. */
type Session =
  | { state: "refused"; status: number }
  | { state: "open"; visitorToken: string; screenRun: PublicScreenRun; failure: number | null }
  | { state: "sent" };

/** The session after a result: the next page, the end, or the same page with why it was refused. */
function next(session: Extract<Session, { state: "open" }>, move: PublicMove): Session {
  switch (move.outcome) {
    case "moved":
      return { ...session, screenRun: move.screenRun, failure: null };
    case "ended":
      return { state: "sent" };
    case "refused":
      return { ...session, failure: move.status };
  }
}

function Sent() {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-12 text-center">
      <CheckCircle aria-hidden weight="duotone" className="size-10 text-primary" />
      <h1 className="text-xl font-semibold tracking-tight">{t("publicProcesses.sent")}</h1>
      <p className="text-sm text-muted-foreground">{t("publicProcesses.sentDetail")}</p>
    </div>
  );
}

/** Why a request did not go through, by its HTTP status: the visitor's next step differs. */
function Failure({ status, ref }: { status: number; ref?: Ref<HTMLParagraphElement> }) {
  return (
    <p
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
    >
      {t(FAILURES[status] ?? "publicProcesses.failed")}
    </p>
  );
}

const FAILURES: Partial<Record<number, Parameters<typeof t>[0]>> = {
  400: "publicProcesses.refused",
  404: "publicProcesses.startAgain",
  409: "publicProcesses.startAgain",
  413: "publicProcesses.tooLong",
  429: "publicProcesses.tooMany",
};
