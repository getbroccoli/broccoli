import { JSONUIProvider, Renderer } from "@json-render/react";
import { parsePageSpec } from "@broccoli/web-sdk/pages";

import { PageFailureBoundary, type PageIds } from "./PageFailureBoundary";
import { PAGE_REGISTRY } from "./pageRegistry";

type Props = {
  /** The page's spec as the server sent it, read here before anything renders. */
  spec: unknown;
  ids: PageIds;
};

/** A page step's page, drawn from its spec over the page catalog; a page that fails shows "This page needs fixing". */
export function PageView({ spec, ids }: Props) {
  return (
    <PageFailureBoundary ids={ids}>
      <CheckedPage spec={spec} />
    </PageFailureBoundary>
  );
}

function CheckedPage({ spec }: { spec: unknown }) {
  const parsed = parsePageSpec(spec);
  // The boundary shows and logs it, as it does a component that fails to render.
  if (!parsed.spec) throw new Error(`The page spec ${parsed.problem}`);
  return (
    <JSONUIProvider registry={PAGE_REGISTRY}>
      <Renderer spec={parsed.spec} registry={PAGE_REGISTRY} />
    </JSONUIProvider>
  );
}
