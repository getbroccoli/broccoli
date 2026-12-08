import { useNavigate, useRouter } from "@tanstack/react-router";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { useRef } from "react";
import { toast } from "sonner";

import { type AppPageQuery, CallPageActionDocument } from "@/__generated__/graphql";
import { type AppPageHandlers, PageView } from "@/features/processes";
import { t } from "@/i18n";

import { addressOf, withResult } from "./addressOf";
import { refusalOf } from "./refusalOf";

type Props = { page: NonNullable<AppPageQuery["appPage"]> };

/**
 * A module's page at its own address in the main layout. Its buttons call the module's page
 * actions as the viewer, one at a time, and move to its other pages; nothing is stored by opening it.
 */
export function AppPage({ page }: Props) {
  const navigate = useNavigate();
  const router = useRouter();
  const [call, called] = usePayloadMutation(CallPageActionDocument);
  // One call at a time, and no move while it runs: a row's click is no control the fieldset disables.
  const calling = useRef(false);

  const moveTo = (params: Record<string, unknown>) => {
    const address = addressOf(String(params.page), params.params as Record<string, unknown>);
    if (address) void navigate({ href: address });
  };
  const handlers: AppPageHandlers = {
    navigate: (params) => {
      if (!calling.current) moveTo(params);
    },
    call: ({ name, values, then }) => {
      if (calling.current) return;
      calling.current = true;
      void call({ variables: { input: { action: String(name), valuesJson: values } } })
        .then(async ({ resultJson }) => {
          const next = (then as { navigate?: Record<string, unknown> } | undefined)?.navigate;
          if (next) {
            moveTo({
              ...next,
              params: withResult(next.params as Record<string, unknown>, resultJson),
            });
            return;
          }
          await router.invalidate();
          toast(t("appPages.saved"));
        })
        // A failure shows through `payloadError` or `error`.
        .catch(() => undefined)
        .finally(() => (calling.current = false));
    },
  };
  const failure = refusalOf(called.payloadError, called.error);
  return (
    // Disabled while a call is on its way, so a second press cannot send it twice.
    <fieldset disabled={called.loading} className="flex min-w-0 flex-col gap-4">
      {failure && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          {failure}
        </p>
      )}
      <PageView
        spec={page.specJson}
        state={page.stateJson}
        focusHeading={false}
        actions={{ kind: "app", handlers }}
        ids={{ moduleId: page.moduleId }}
      />
    </fieldset>
  );
}
