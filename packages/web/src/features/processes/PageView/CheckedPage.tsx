import { createStateStore, JSONUIProvider, Renderer } from "@json-render/react";
import { type PageSpec, parsePageSpec } from "@broccoli/web-sdk/pages";
import { useEffect, useRef, useState } from "react";

import { PAGE_REGISTRY } from "./pageRegistry";
import { PageSpecRefusal } from "./pageSpecRefusal";

type Props = {
  spec: unknown;
  state: unknown;
  focusHeading: boolean;
  onResult: (result: string, state: unknown, spec: PageSpec) => void;
};

/** The page drawn from its spec, read first; a spec the catalog refuses throws a `PageSpecRefusal`. */
export function CheckedPage({ spec, state, focusHeading, onResult }: Props) {
  const container = useRef<HTMLDivElement>(null);
  // One store per visit: the page's inputs write to it and its result sends it.
  const [store] = useState(() => createStateStore(isObject(state) ? state : {}));
  // The control that gave the last page its result is gone: the new page's heading takes focus,
  // unless the person moved focus elsewhere meanwhile.
  useEffect(() => {
    const focusLost = document.activeElement === null || document.activeElement === document.body;
    if (focusHeading && focusLost) {
      container.current?.querySelector("h1")?.focus();
    }
  }, [focusHeading]);
  const parsed = parsePageSpec(spec);
  // The boundary shows and logs it, as it does a component that fails to render.
  if (!parsed.spec) throw new PageSpecRefusal(`The page spec ${parsed.problem}`);
  return (
    <div ref={container} className="contents">
      <JSONUIProvider
        registry={PAGE_REGISTRY}
        store={store}
        handlers={{
          result: ({ code }) => onResult(String(code), store.getSnapshot(), parsed.spec),
        }}
      >
        <Renderer spec={parsed.spec} registry={PAGE_REGISTRY} />
      </JSONUIProvider>
    </div>
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
