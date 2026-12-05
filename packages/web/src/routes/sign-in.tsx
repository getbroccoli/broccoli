import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { signInWithTicket, ticketFromFragment } from "@/features/sandbox";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

/** A sandbox's sign-in link from live, `/sign-in#<ticket>`: uses the ticket once, then opens the app. */
export const Route = createFileRoute("/sign-in")({
  component: function SandboxSignIn() {
    const [refused, setRefused] = useState(false);
    useEffect(() => {
      const ticket = ticketFromFragment(window.location.hash);
      // The ticket leaves the address bar and the history before it is used.
      window.history.replaceState(null, "", window.location.pathname);
      void (async () => {
        if (ticket && (await signInWithTicket(ticket))) {
          // A full load, so the app reads the new session from the start.
          window.location.replace("/");
        } else {
          setRefused(true);
        }
      })();
    }, []);
    return (
      <AuthCard
        title={t("sandbox.signIn.title")}
        description={refused ? t("sandbox.signIn.refused") : undefined}
      >
        {null}
      </AuthCard>
    );
  },
});
