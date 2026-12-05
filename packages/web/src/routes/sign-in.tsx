import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { signInWithTicket, ticketFromFragment } from "@/features/sandbox";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

/** A sandbox's sign-in link from live, `/sign-in#<ticket>`: uses the ticket once, then opens the app. */
export const Route = createFileRoute("/sign-in")({
  component: function SandboxSignIn() {
    const [refused, setRefused] = useState(false);
    // The latest ticket being used; it survives React's repeated effect in development, which finds
    // the fragment already removed.
    const redeeming = useRef<string | null>(null);
    useEffect(() => {
      const redeem = () => {
        const ticket = ticketFromFragment(window.location.hash);
        // The ticket leaves the address bar and the history before it is used.
        window.history.replaceState(window.history.state, "", window.location.pathname);
        if (!ticket) {
          if (!redeeming.current) setRefused(true);
          return;
        }
        redeeming.current = ticket;
        setRefused(false);
        void signInWithTicket(ticket).then((signedIn) => {
          // A newer link took over; its own answer decides.
          if (redeeming.current !== ticket) return;
          if (signedIn) {
            // A full load, so the app reads the new session from the start.
            window.location.replace("/");
          } else {
            redeeming.current = null;
            setRefused(true);
          }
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
        description={refused ? t("sandbox.signIn.refused") : undefined}
      >
        {null}
      </AuthCard>
    );
  },
});
