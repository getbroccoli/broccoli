// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A call reads the page's lists and records again, which the cache alone cannot.
import { useApolloClient } from "@apollo/client/react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  type PageForms,
  PageFieldWrite,
  PageNotice,
  PageTrail,
  PageView,
  type TrackedCallOutcome,
  usePageForms,
} from "@/features/processes";
import { addressOf, renamedAddress, tooManyListedReason, withResult } from "./addressOf";
import { forgetRecordReads } from "./cache";
import { refreshPage } from "./refreshPage";
import { savedToastOf } from "./savedToastOf";
import { partitionFieldErrors, refusalOf, refusedOutcome } from "./refusalOf";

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
  // The page's forms, so a refusal reaches the form that submitted it and no other.
  const forms = usePageForms();
  const { fields: mountedFields, action } = useSyncExternalStore(forms.subscribe, forms.snapshot);
  const [submittedForm, setSubmittedForm] = useState<object | null>(null);
  const [fieldRefusal, setFieldRefusal] = useState<FieldRefusal | null>(null);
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
    const clear = () => {
      if (!calling.current) reset();
      setFieldRefusal(null);
    };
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

  const { moveTo, moveAfter } = usePageMoves(apolloClient.cache);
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
    callForm: object | null,
  ): Promise<TrackedCallOutcome | null> => {
    let resultJson: unknown;
    try {
      ({ resultJson } = await trackedCall({
        variables: { input: { action: String(name), valuesJson: values } },
      }));
    } catch (error) {
      return left.current
        ? null
        : refusedOutcome(error, callForm, forms.snapshot().fields, options.field);
    }
    if (left.current) return null;
    if (!moveAfter(resultJson, then, options)) await refreshAfter(options, resultJson);
    return { status: "saved" };
  };
  /** Saves the field a form's `change` sent through `saveField`, as a tracked call with no toast. */
  const saveFieldTracked = async (
    write: FieldWrite,
    options: CallOptions,
    callForm: object | null,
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
      return left.current
        ? null
        : refusedOutcome(error, callForm, forms.snapshot().fields, options.field);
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
    return followFieldRefusal(request, forms, setFieldRefusal);
  };
  const emitFollowing = (emit: () => void, request: TrackedRequest | SavedCallback) => {
    tracking.current = request;
    try {
      emit();
    } finally {
      tracking.current = null;
    }
  };
  const startAction = () => {
    if (!calling.current) reset();
    return forms.startAction();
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
      request.outcome = saveFieldTracked(write, request, startAction());
    },
    call: (params) => {
      const request = tracking.current;
      tracking.current = null;
      if (request && !("onSaved" in request)) {
        // One emit follows one call; a later action of the same binding runs as any other.
        request.outcome = callTracked(params, request, startAction());
        return;
      }
      const { name, values, then } = params;
      if (calling.current) return;
      setSubmittedForm(startAction());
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
  const part = useMemo(
    () =>
      partitionFieldErrors(
        called.payloadError?.__typename === "InvalidInputError"
          ? (called.payloadError.fields ?? NO_FIELD_ERRORS)
          : NO_FIELD_ERRORS,
        submittedForm,
        mountedFields,
      ),
    [called.payloadError, mountedFields, submittedForm],
  );
  const failure =
    (fieldRefusal?.action === action && fieldRefusal.reason) ||
    refusalOf(called.payloadError, called.error, new Set(part.inline.map(({ field }) => field)));
  const fieldErrorsOf = useCallback(
    (form: object) => (form === submittedForm ? part.inline : NO_FIELD_ERRORS),
    [part, submittedForm],
  );
  const alert = failure && dialogs === 0 && refusalAlert(failure);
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
                fieldErrorsOf,
                saves,
                takeRefusal,
                callFrom,
                forms,
                emitWithSuccess: (emit, onSaved) => emitFollowing(emit, { onSaved }),
                refresh: () => refreshAfter({ toast: false }, undefined),
              }}
            >
              <PageView
                spec={page.specJson}
                state={page.stateJson}
                focusHeading={false}
                actions={{ kind: "app", handlers }}
                ids={{ moduleId: page.moduleId, path: page.path }}
              />
            </PageCall>
          </PageFieldWrite>
        </PageTrail>
      </PageNotice>
    </fieldset>
  );
}

function refusalAlert(reason: string) {
  return (
    <p
      role="alert"
      className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
    >
      {reason}
    </p>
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

type FieldRefusal = { action: number; reason: string };

/** Publishes a field save's remaining reason while its action is still current. */
/** Moves to the page params address, or to the one a call's `then` addresses with its result. */
function usePageMoves(cache: Parameters<typeof forgetRecordReads>[0]) {
  const navigate = useNavigate();
  /** Opens the page the params address; false when they address none. */
  const moveTo = (params: Record<string, unknown>, beforeMoving?: () => void) => {
    const address = addressOf(String(params.page), params.params as Record<string, unknown>);
    const tooMany = !address && tooManyListedReason(params.params as Record<string, unknown>);
    if (tooMany) toast.error(tooMany);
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
        forgetRecordReads(cache);
        if (options.toast) toastSaved(resultJson);
      })
    );
  };
  return { moveTo, moveAfter };
}

async function followFieldRefusal(
  request: TrackedRequest,
  forms: PageForms,
  publish: (refusal: FieldRefusal) => void,
): Promise<TrackedCallOutcome | null> {
  const action = forms.snapshot().action;
  const outcome = await request.outcome;
  if (
    request.field !== undefined &&
    outcome?.status === "refused" &&
    outcome.alert &&
    forms.snapshot().action === action
  ) {
    publish({ action, reason: outcome.reason });
  }
  return outcome ?? null;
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
