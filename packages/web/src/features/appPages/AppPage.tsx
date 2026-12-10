// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A call reads the page's lists and records again, which the cache alone cannot.
import { useApolloClient } from "@apollo/client/react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { type AppPageQuery, CallPageActionDocument } from "@/__generated__/graphql";
import {
  type AppPageHandlers,
  NO_FIELD_ERRORS,
  PageCall,
  PageNotice,
  PageTrail,
  PageView,
} from "@/features/processes";
import { t } from "@/i18n";

import { addressOf, withResult } from "./addressOf";
import { formFieldNamesOf } from "./formFieldNamesOf";
import { refreshPage } from "./refreshPage";
import { refusalOf } from "./refusalOf";

type Props = { page: NonNullable<AppPageQuery["appPage"]> };

/**
 * A module's page at its own address in the main layout. Its buttons call the module's page
 * actions as the viewer, one at a time, and move to its other pages; nothing is stored by opening it.
 */
export function AppPage({ page }: Props) {
  const navigate = useNavigate();
  const router = useRouter();
  const apolloClient = useApolloClient();
  const [call, called] = usePayloadMutation(CallPageActionDocument);
  // One call at a time, and no move while it runs: a row's click is no control the fieldset disables.
  const calling = useRef(false);
  // `calling` as a render sees it, so the page stays disabled while a call saves and reads again.
  const [busy, setBusy] = useState(false);
  // A call answered after the viewer left the page neither moves them nor reloads.
  const left = useRef(false);
  // Counts the calls that saved and kept the viewer here, so a dialog over the page closes on each.
  const [saves, setSaves] = useState(0);
  // Open dialogs, each showing the refusal in place of the page, from none.
  const [dialogs, setDialogs] = useState(0);
  const { reset } = called;
  const takeRefusal = useCallback(() => {
    // A call still on its way keeps its outcome, wherever it shows.
    const clear = () => !calling.current && reset();
    clear();
    setDialogs((count) => count + 1);
    return () => {
      clear();
      setDialogs((count) => count - 1);
    };
  }, [reset]);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  /** Opens the page the params address; false when they address none. */
  const moveTo = (params: Record<string, unknown>) => {
    const address = addressOf(String(params.page), params.params as Record<string, unknown>);
    if (address) void navigate({ href: address });
    return address !== null;
  };
  const handlers: AppPageHandlers = {
    navigate: (params) => {
      if (!calling.current) moveTo(params);
    },
    call: ({ name, values, then }) => {
      if (calling.current) return;
      calling.current = true;
      setBusy(true);
      void call({ variables: { input: { action: String(name), valuesJson: values } } })
        .then(async ({ resultJson }) => {
          if (left.current) return;
          const next = (then as { navigate?: Record<string, unknown> } | undefined)?.navigate;
          const params = next && withResult(next.params as Record<string, unknown>, resultJson);
          // A result that addresses no page still saved, so the page says so where it is.
          if (next && moveTo({ ...next, params })) return;
          setSaves((count) => count + 1);
          await refreshPage(router, apolloClient).catch((error: unknown) => {
            // Only its name: an error's text may carry record values.
            console.error("Page failed to refresh after a call", (error as Error).name);
          });
          toast(t("appPages.saved"));
        })
        // A failure shows through `payloadError` or `error`.
        .catch(() => undefined)
        .finally(() => {
          calling.current = false;
          setBusy(false);
        });
    },
  };
  const failure = refusalOf(called.payloadError, called.error, formFieldNamesOf(page.specJson));
  const fieldErrors =
    called.payloadError?.__typename === "InvalidInputError"
      ? called.payloadError.fields
      : NO_FIELD_ERRORS;
  const alert = failure && dialogs === 0 && (
    <p
      role="alert"
      className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
    >
      {failure}
    </p>
  );
  // A Page root shows the alert under its header; any other root, above the page.
  const framed = rootTypeOf(page.specJson) === "Page";
  return (
    // Disabled while a call runs and the page reads again, so a second press cannot be sent twice or be dropped.
    <fieldset disabled={busy} className="min-w-0">
      {!framed && alert}
      <PageNotice value={framed && alert}>
        <PageTrail value={trailOf(page.trailJson)}>
          <PageCall value={{ busy, refusal: failure, fieldErrors, saves, takeRefusal }}>
            <PageView
              spec={page.specJson}
              state={page.stateJson}
              focusHeading={false}
              actions={{ kind: "app", handlers }}
              ids={{ moduleId: page.moduleId }}
            />
          </PageCall>
        </PageTrail>
      </PageNotice>
    </fieldset>
  );
}

function rootTypeOf(spec: unknown): unknown {
  const { root, elements } = (spec ?? {}) as { root?: string; elements?: Record<string, unknown> };
  return (elements?.[root ?? ""] as { type?: unknown } | undefined)?.type;
}

/** The pages above this one; a malformed answer shows none rather than a broken header. */
function trailOf(json: unknown): { label: string; to: string }[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((entry: { title?: unknown; address?: unknown }) =>
    typeof entry?.title === "string" && typeof entry.address === "string"
      ? [{ label: entry.title, to: entry.address }]
      : [],
  );
}
