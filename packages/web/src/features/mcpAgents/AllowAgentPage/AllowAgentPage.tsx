import { useQuery } from "@apollo/client/react";
import { Check, Robot } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { AllowAgentDocument } from "@/__generated__/graphql";
import { signOut } from "@/features/auth";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

import { answerAgent, readAgentClientName } from "./allowAgentApi";
import { allowPromises } from "./allowPromises";
import { consentKind } from "./consentKind";
import { agentParts } from "../agentParts";

type Props = {
  /** The agent's request, as Broccoli's OAuth server signed it. */
  signedRequest: string;
};

/**
 * Where a person allows their own agent to act as them, opened by Broccoli's OAuth server with the
 * agent's request signed in the query. Either answer sends the browser back to the agent.
 */
export function AllowAgentPage({ signedRequest }: Props) {
  const request = new URLSearchParams(signedRequest);
  const clientId = request.get("client_id") ?? "";
  const scopes = new Set((request.get("scope") ?? "").split(" "));
  const clientName = useAgentClientName(clientId);
  const { data, error } = useQuery(AllowAgentDocument);
  const writePromises = agentParts.useParts().map(({ writePromise }) => writePromise);
  const canDevelopModules = (data?.me?.operations ?? []).includes(DEVELOP_MODULES);
  const [answering, setAnswering] = useState(false);
  const [outcome, setOutcome] = useState<"expired" | "failed" | null>(null);
  const client = clientName ?? t("mcpAgents.allow.unnamedClient");
  const current = data?.myAgentConnection ?? null;
  const kind = consentKind({ clientId, scopes, current });
  const widening = kind === "SAME_AGENT_WIDENING";
  const replaced = kind === "REPLACING_ANOTHER_AGENT" ? current : null;
  const me = data?.me;
  const employee = me?.employee;

  const answer = async (allow: boolean) => {
    setAnswering(true);
    const result = await answerAgent(allow, signedRequest);
    if (typeof result === "object") {
      window.location.assign(result.returnTo);
      return;
    }
    setOutcome(result);
    setAnswering(false);
  };

  if (outcome === "expired") {
    return (
      <AuthCard
        title={t("mcpAgents.expired.title")}
        description={t("mcpAgents.expired.description")}
      >
        {null}
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title={t(widening ? "mcpAgents.allow.widenTitle" : "mcpAgents.allow.title", { client })}
    >
      <div className="flex flex-col gap-5">
        {clientName && (
          <p className="text-xs text-muted-foreground">
            {t("mcpAgents.allow.clientNamed", { client: clientName })}
          </p>
        )}
        <div className="flex items-center gap-3 rounded-xl bg-app-backdrop px-3 py-2.5">
          <Robot size={20} className="text-brand-deep" aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="truncate text-sm font-medium">
              {employee ? `${employee.firstName} ${employee.lastName}` : me?.email}
            </span>
            {employee && (
              <span className="truncate text-xs text-muted-foreground">{me?.email}</span>
            )}
          </span>
          <button
            type="button"
            className="text-xs underline-offset-2 hover:underline"
            onClick={() =>
              void signInAsSomeoneElse(signedRequest).then(
                (signedOut) => signedOut || setOutcome("failed"),
              )
            }
          >
            {t("mcpAgents.allow.notYou")}
          </button>
        </div>
        {widening && (
          <p role="note" className="rounded-lg border px-3 py-2.5 text-sm">
            {t("mcpAgents.allow.widenConnected", { client })}
          </p>
        )}
        <ul className="flex flex-col gap-2.5 text-sm">
          {allowPromises(scopes, writePromises, canDevelopModules).map((promise) => (
            <li key={promise} className="flex gap-2.5">
              <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-brand" aria-hidden />
              {promise}
            </li>
          ))}
        </ul>
        {replaced && (
          <p role="note" className="rounded-lg border px-3 py-2.5 text-sm">
            {t("mcpAgents.allow.replaces", {
              client: replaced.clientName ?? t("mcpAgents.allow.unnamedClient"),
              date: dayAndMonthOf(replaced.connectedAt),
            })}
          </p>
        )}
        {(outcome === "failed" || error) && (
          <p role="alert" className="text-sm text-destructive">
            {t("mcpAgents.allow.failed")}
          </p>
        )}
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            disabled={answering}
            onClick={() => void answer(false)}
          >
            {t("mcpAgents.allow.cancel")}
          </Button>
          {/* Only once the page shows who allows it and what it replaces. */}
          <Button
            className="flex-1"
            disabled={answering || !data}
            onClick={() => void answer(true)}
          >
            {t("mcpAgents.allow.allow")}
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {t("mcpAgents.allow.noPassword")}
        </p>
      </div>
    </AuthCard>
  );
}

/** The name the agent's app gave itself, read once the page opens; null until then or without one. */
function useAgentClientName(clientId: string): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void readAgentClientName(clientId).then((read) => current && setName(read));
    return () => {
      current = false;
    };
  }, [clientId]);
  return name;
}

/**
 * Signs out and shows sign-in with the agent's request, so the right person allows it; false when
 * signing out failed, leaving the page as it is.
 */
async function signInAsSomeoneElse(signedRequest: string): Promise<boolean> {
  if (!(await signOut())) return false;
  window.location.assign(`/api/auth/agent/sign-in?${signedRequest}`);
  return true;
}

function dayAndMonthOf(dateTime: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(
    new Date(dateTime),
  );
}

/** The operation only the owner profile holds today: the person may have their agent build modules. */
const DEVELOP_MODULES = "DEVELOP_MODULES";
