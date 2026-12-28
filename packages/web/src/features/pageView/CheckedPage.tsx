import { createStateStore, JSONUIProvider, Renderer } from "@json-render/react";
import { type PageSpec, parsePageSpec } from "@getbroccoli/web-sdk/pages";
import { useEffect, useRef, useState } from "react";

import { BulkDialogs } from "./bulkAction";
import { createDraftUploads, DraftUploads } from "./draftUploads";
import { PageSpec as PageSpecContext } from "./pageSpec";
import { PAGE_REGISTRY } from "./pageRegistry";
import { PageSpecRefusal } from "./pageSpecRefusal";

/** What a page's actions do, by the kind of page: a step's result, or an app page's calls and moves. */
export type PageActions =
  | { kind: "process"; onResult: (result: string, state: unknown, spec: PageSpec) => void }
  | { kind: "app"; handlers: AppPageHandlers };

/** An app page's `call`, `createRecord`, `navigate` and `saveField`, each given its params as the page resolved them. */
export type AppPageHandlers = Record<
  "call" | "createRecord" | "navigate" | "saveField",
  (params: Record<string, unknown>) => void
>;

type Props = {
  spec: unknown;
  state: unknown;
  focusHeading: boolean;
  actions: PageActions;
};

/** The page drawn from its spec, read first; a spec the catalog refuses throws a `PageSpecRefusal`. */
export function CheckedPage({ spec, state, focusHeading, actions }: Props) {
  const container = useRef<HTMLDivElement>(null);
  // One store per visit: the page's inputs write to it and its result sends it.
  const [store] = useState(() => createStateStore(isObject(state) ? state : {}));
  const [uploads] = useState(createDraftUploads);
  const [bulkDialogs] = useState(() => new Map<string, () => void>());
  // A refreshed page's state replaces what the server fills, keeping what the page's inputs wrote.
  const shown = useRef(state);
  useEffect(() => {
    if (shown.current === state || !isObject(state)) return;
    shown.current = state;
    for (const [key, value] of Object.entries(state)) store.set(`/${key}`, value);
  }, [state, store]);
  // The control that gave the last page its result is gone: the new page's heading takes focus,
  // unless the person moved focus elsewhere meanwhile.
  useEffect(() => {
    const focusLost = document.activeElement === null || document.activeElement === document.body;
    if (focusHeading && focusLost) {
      container.current?.querySelector("h1")?.focus();
    }
  }, [focusHeading]);
  const parsed = parsePageSpec(spec, { kind: actions.kind });
  // The boundary shows and logs it, as it does a component that fails to render.
  if (!parsed.spec) throw new PageSpecRefusal(`The page spec ${parsed.problem}`);
  const handlers =
    actions.kind === "process"
      ? {
          result: ({ code }: Record<string, unknown>) =>
            actions.onResult(String(code), store.getSnapshot(), parsed.spec),
        }
      : actions.handlers;
  return (
    <div ref={container} className="contents">
      <PageSpecContext value={parsed.spec}>
        <DraftUploads value={uploads}>
          <JSONUIProvider registry={PAGE_REGISTRY} store={store} handlers={handlers}>
            <BulkDialogs value={bulkDialogs}>
              <Renderer spec={parsed.spec} registry={PAGE_REGISTRY} />
            </BulkDialogs>
          </JSONUIProvider>
        </DraftUploads>
      </PageSpecContext>
    </div>
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
