import { createFileRoute, redirect } from "@tanstack/react-router";

import { loginSearch, SignIn } from "@/features/auth";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

export const Route = createFileRoute("/login")({
  validateSearch: loginSearch,
  beforeLoad: ({ context: { me }, search }) => {
    if (me) {
      // An API address, such as an agent's authorization, is no page of the app: load it.
      const reloadDocument = search.redirect.startsWith("/api/");
      throw redirect({ href: search.redirect, replace: true, reloadDocument });
    }
  },
  component: function Login() {
    const { mode } = Route.useRouteContext();
    // A sandbox has no passwords: people open it from live with a one-time link.
    return mode === "SANDBOX" ? (
      <AuthCard title={t("auth.login.title")} description={t("sandbox.login.description")}>
        {null}
      </AuthCard>
    ) : (
      <AuthCard title={t("auth.login.title")} description={t("auth.login.description")}>
        <SignIn />
      </AuthCard>
    );
  },
});
