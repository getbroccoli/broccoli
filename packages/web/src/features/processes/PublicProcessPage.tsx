import { CheckCircle } from "@phosphor-icons/react";
import { inputStateOf, type PageSpec } from "@getbroccoli/web-sdk/pages";
import { type Ref, useEffect, useRef, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { PageView } from "@/features/pageView";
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
  const fields = useRef<HTMLFieldSetElement>(null);
  const failed = session.state === "open" && session.failure !== null;
  useEffect(() => {
    // Send is disabled while sending, which drops focus to the page's start; a refusal moves it to why.
    if (failed && !sending && document.activeElement === document.body) {
      failureMessage.current?.focus();
    }
  }, [failed, sending]);

  if (session.state === "refused") return <Failure status={session.status} />;
  if (session.state === "sent") return <Sent />;
  if (session.state === "unsure") return <MayHaveArrived />;
  const { visitorToken, screenRun, failure } = session;
  const { page } = screenRun;

  const giveResult = (result: string, state: unknown, spec: PageSpec) => {
    if (sending) return;
    // The inputs sit in no form, so the browser checks them here: it names the field and focuses it.
    const invalid = fields.current?.querySelector<HTMLInputElement>(
      "input:invalid, textarea:invalid",
    );
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    setSending(true);
    const given = { visitorToken, screenRunId: screenRun.id, visit: page.visit, result };
    // The server reads only the page's inputs; what earlier steps returned stays here.
    const inputs = inputStateOf(spec, state);
    void givePublicResult({ moduleId, processKey }, given, inputs, honeypot.current?.value ?? "")
      .catch((): PublicMove => ({ outcome: "refused", status: 0 }))
      .then((move) => setSession(next(session, move)))
      .finally(() => setSending(false));
  };
  return (
    // Disabled while a result is on its way, so a second press cannot answer the same visit.
    <fieldset ref={fields} disabled={sending} className="flex min-w-0 flex-col gap-4">
      {failure !== null && <Failure status={failure} ref={failureMessage} />}
      <PageView
        key={page.visit}
        spec={page.spec}
        state={page.state}
        focusHeading={page.visit > 1}
        actions={{ kind: "process", onResult: giveResult }}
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
  | { state: "sent" }
  | { state: "unsure" };

/**
 * The session after a result: the next page, the end, the same page with why it was refused, or,
 * when the run is gone, unsure whether an earlier send whose answer was lost already arrived.
 */
function next(session: Extract<Session, { state: "open" }>, move: PublicMove): Session {
  switch (move.outcome) {
    case "moved":
      return { ...session, screenRun: move.screenRun, failure: null };
    case "ended":
      return { state: "sent" };
    case "refused":
      return GONE.has(move.status) ? { state: "unsure" } : { ...session, failure: move.status };
  }
}

/** Statuses that say the run can take no result: it ended, maybe by a send that did arrive, or expired. */
const GONE = new Set([404, 409]);

function Sent() {
  const heading = useRef<HTMLHeadingElement>(null);
  // Send is gone with the form, so focus moves to what replaced it, which screen readers then read.
  useEffect(() => heading.current?.focus(), []);
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-12 text-center">
      <CheckCircle aria-hidden weight="duotone" className="size-10 text-primary" />
      <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">
        {t("publicProcesses.sent")}
      </h1>
      <p className="text-sm text-muted-foreground">{t("publicProcesses.sentDetail")}</p>
    </div>
  );
}

/**
 * The run can take no more, and a send whose answer was lost may have arrived: starting again is
 * the visitor's own choice, so a request is not sent twice by accident.
 */
function MayHaveArrived() {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => message.current?.focus(), []);
  return (
    <div className="flex flex-col items-start gap-4">
      <p
        ref={message}
        role="alert"
        tabIndex={-1}
        className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
      >
        {t("publicProcesses.mayHaveArrived")}
      </p>
      <Button onClick={() => window.location.reload()}>{t("publicProcesses.startAgain")}</Button>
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
  0: "publicProcesses.unconfirmed",
  400: "publicProcesses.refused",
  413: "publicProcesses.tooLong",
  429: "publicProcesses.tooMany",
};
