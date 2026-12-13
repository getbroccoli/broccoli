// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A call reads the page's lists and records again, which the cache alone cannot.
import { useApolloClient } from "@apollo/client/react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  type AppPageQuery,
  CallPageActionDocument,
  SaveRecordFieldDocument,
} from "@/__generated__/graphql";
import {
  type AppPageHandlers,
  type CallOptions,
  type FieldWrite,
  NO_FIELD_ERRORS,
  PageCall,
  type PageFieldError,
  PageFieldWrite,
  PageNotice,
  PageTrail,
  PageView,
  type TrackedCallOutcome,
} from "@/features/processes";
import { t } from "@/i18n";

import { addressOf, renamedAddress, withResult } from "./addressOf";
import { formFieldNamesOf } from "./formFieldNamesOf";
import { refreshPage } from "./refreshPage";
import { savedToastOf } from "./savedToastOf";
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
  // Its own run, so a field's refusal never fills the page alert.
  const [trackedCall] = usePayloadMutation(CallPageActionDocument);
  const [trackedSave] = usePayloadMutation(SaveRecordFieldDocument);
  // The call `callFrom` follows, set only while its emit runs.
  const tracking = useRef<TrackedRequest | SavedCallback | null>(null);
  // The field a form's `change` saves through `saveField`, set only while its emit runs.
  const fieldWriteRef = useRef<FieldWrite | null>(null);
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
  const moveTo = (params: Record<string, unknown>, beforeMoving?: () => void) => {
    const address = addressOf(String(params.page), params.params as Record<string, unknown>);
    if (address) {
      beforeMoving?.();
      void navigate({ href: address });
    }
    return address !== null;
  };
  /** Opens the page the call's `then` addresses with its result, toasting first when asked; false when it addresses none. */
  const moveAfter = (resultJson: unknown, then: unknown, options: { toast: boolean }) => {
    const next = (then as { navigate?: Record<string, unknown> } | undefined)?.navigate;
    const params = next && withResult(next.params as Record<string, unknown>, resultJson);
    return (
      next !== undefined &&
      moveTo({ ...next, params }, () => {
        if (options.toast) toastSaved(resultJson);
      })
    );
  };
  /**
   * Reads the page again after a call saved and kept the viewer here; a page whose address read the
   * value the call changed moves to the new address first, as the old one now finds nothing.
   */
  const refreshAfter = async (options: CallOptions, resultJson: unknown) => {
    const { pathname, searchStr, hash } = router.state.location;
    const renamed =
      options.change && renamedAddress(pathname, options.change.from, options.change.to);
    if (renamed)
      await navigate({ href: `${renamed}${searchStr}${hash ? `#${hash}` : ""}`, replace: true });
    await refreshPage(router, apolloClient, page.id).catch((error: unknown) => {
      // Only its name: an error's text may carry record values.
      console.error("Page failed to refresh after a call", (error as Error).name);
    });
    if (options.toast) toastSaved(resultJson);
  };
  /** A call a part follows on its own: the page stays usable, and several may run at once. */
  const callTracked = async (
    { name, values, then }: Record<string, unknown>,
    options: CallOptions,
  ): Promise<TrackedCallOutcome | null> => {
    let resultJson: unknown;
    try {
      ({ resultJson } = await trackedCall({
        variables: { input: { action: String(name), valuesJson: values } },
      }));
    } catch (error) {
      return left.current ? null : refusedOutcome(error);
    }
    if (left.current) return null;
    if (!moveAfter(resultJson, then, options)) await refreshAfter(options, resultJson);
    return { status: "saved" };
  };
  /** Saves the field a form's `change` sent through `saveField`, as a tracked call with no toast. */
  const saveFieldTracked = async (
    write: FieldWrite,
    options: CallOptions,
  ): Promise<TrackedCallOutcome | null> => {
    try {
      await trackedSave({
        variables: {
          input: {
            recordType: write.recordType,
            recordId: write.recordId,
            field: write.field,
            valueJson: write.value,
          },
        },
      });
    } catch (error) {
      return left.current ? null : refusedOutcome(error);
    }
    if (left.current) return null;
    await refreshAfter(options, null);
    return { status: "saved" };
  };
  /**
   * Follows the call `emit` starts. json-render 0.23 runs the `call` handler inside `emit()`, so the
   * handler finds `tracking` set; were an upgrade to await first, this resolves null and the part shows no outcome.
   */
  const callFrom = (emit: () => void, options: CallOptions) => {
    const request: TrackedRequest = { ...options };
    emitFollowing(emit, request);
    return request.outcome ?? Promise.resolve(null);
  };
  const emitFollowing = (emit: () => void, request: TrackedRequest | SavedCallback) => {
    tracking.current = request;
    try {
      emit();
    } finally {
      tracking.current = null;
    }
  };
  const handlers: AppPageHandlers = {
    navigate: (params) => {
      if (!calling.current) moveTo(params);
    },
    saveField: () => {
      const request = tracking.current;
      const write = fieldWriteRef.current;
      if (!request || "onSaved" in request || !write) return;
      // One emit follows one save; a later action of the same binding runs as any other.
      tracking.current = null;
      request.outcome = saveFieldTracked(write, request);
    },
    call: (params) => {
      const request = tracking.current;
      tracking.current = null;
      if (request && !("onSaved" in request)) {
        // One emit follows one call; a later action of the same binding runs as any other.
        request.outcome = callTracked(params, request);
        return;
      }
      const { name, values, then } = params;
      if (calling.current) return;
      calling.current = true;
      setBusy(true);
      void call({ variables: { input: { action: String(name), valuesJson: values } } })
        .then(async ({ resultJson }) => {
          // A result that addresses no page still saved, so the page says so where it is.
          if (left.current) return;
          request?.onSaved();
          if (moveAfter(resultJson, then, { toast: true })) return;
          setSaves((count) => count + 1);
          await refreshAfter({ toast: true }, resultJson);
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
          <PageFieldWrite value={fieldWriteRef}>
            <PageCall
              value={{
                busy,
                refusal: failure,
                fieldErrors,
                saves,
                takeRefusal,
                callFrom,
                emitWithSuccess: (emit, onSaved) => emitFollowing(emit, { onSaved }),
              }}
            >
              <PageView
                spec={page.specJson}
                state={page.stateJson}
                focusHeading={false}
                actions={{ kind: "app", handlers }}
                ids={{ moduleId: page.moduleId }}
              />
            </PageCall>
          </PageFieldWrite>
        </PageTrail>
      </PageNotice>
    </fieldset>
  );
}

function rootTypeOf(spec: unknown): unknown {
  const { root, elements } = (spec ?? {}) as { root?: string; elements?: Record<string, unknown> };
  return (elements?.[root ?? ""] as { type?: unknown } | undefined)?.type;
}

/** A call `callFrom` follows: how it ends, and its outcome once the `call` handler took it. */
type TrackedRequest = CallOptions & { outcome?: Promise<TrackedCallOutcome | null> };
type SavedCallback = { onSaved: () => void };

/** The result's own message as a toast; a call without one saves quietly. */
function toastSaved(resultJson: unknown) {
  const message = savedToastOf(resultJson);
  if (message) toast.success(message);
}

/** A tracked call's refusal: why, as the page would say it, and the fields it named. */
function refusedOutcome(error: unknown): TrackedCallOutcome {
  const payloadError =
    error instanceof PayloadFailure ? (error.payloadError as PayloadError) : null;
  const reason = refusalOf(payloadError, payloadError ? null : error, NO_FIELD_NAMES);
  return {
    status: "refused",
    reason: reason ?? t("appPages.saveFailed"),
    fieldErrors:
      payloadError?.__typename === "InvalidInputError"
        ? (payloadError.fields ?? NO_FIELD_ERRORS)
        : NO_FIELD_ERRORS,
  };
}

/** A payload error of either tracked mutation, which share their message and field errors. */
type PayloadError = {
  __typename: string;
  message: string;
  fields?: readonly PageFieldError[];
};

/** No form field names, so a tracked refusal keeps the action's own message as its reason. */
const NO_FIELD_NAMES: ReadonlySet<string> = new Set();

/** The pages above this one; a malformed answer shows none rather than a broken header. */
function trailOf(json: unknown): { label: string; to: string }[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((entry: { title?: unknown; address?: unknown }) =>
    typeof entry?.title === "string" && typeof entry.address === "string"
      ? [{ label: entry.title, to: entry.address }]
      : [],
  );
}
