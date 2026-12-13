import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { type NameRefusal, signInWithTicket, ticketFromFragment } from "@/features/sandbox";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

/** Why the link signed nobody in: the link may not sign in, or its sample name reached nobody. */
type Refusal = "LINK" | { reason: NameRefusal; personName: string };

/** A sandbox's sign-in link from live, `/sign-in#<ticket>`: uses the ticket once, then opens the app. */
export const Route = createFileRoute("/sign-in")({
  component: function SandboxSignIn() {
    const [refused, setRefused] = useState<Refusal | null>(null);
    // The latest ticket being used; it survives React's repeated effect in development, which finds
    // the fragment already removed.
    const redeeming = useRef<string | null>(null);
    useEffect(() => {
      const redeem = () => {
        const ticket = ticketFromFragment(window.location.hash);
        // The ticket leaves the address bar and the history before it is used.
        window.history.replaceState(window.history.state, "", window.location.pathname);
        if (!ticket) {
          if (!redeeming.current) setRefused("LINK");
          return;
        }
        redeeming.current = ticket;
        setRefused(null);
        void signInWithTicket(ticket).then((answer) => {
          // A newer link took over; its own answer decides.
          if (redeeming.current !== ticket) return;
          if (answer.outcome === "signedIn") {
            // A full load, so the app reads the new session from the start.
            window.location.replace("/");
            return;
          }
          redeeming.current = null;
          setRefused(
            answer.outcome === "nameRefused"
              ? { reason: answer.reason, personName: answer.personName }
              : "LINK",
          );
        });
      };
      redeem();
      // A new link opened in this tab changes only the fragment.
      window.addEventListener("hashchange", redeem);
      return () => window.removeEventListener("hashchange", redeem);
    }, []);
    return (
      <AuthCard
        title={refused ? t("sandbox.signIn.refusedTitle") : t("sandbox.signIn.title")}
        description={refused ? refusalMessageOf(refused) : undefined}
      >
        {null}
      </AuthCard>
    );
  },
});

/** What the page says about a link that signed nobody in. */
function refusalMessageOf(refused: Refusal): string {
  if (refused === "LINK") return t("sandbox.signIn.refused");
  return t(
    refused.reason === "AMBIGUOUS_PERSON"
      ? "sandbox.signIn.ambiguousPerson"
      : "sandbox.signIn.unknownPerson",
    { name: refused.personName },
  );
}
