import { JSONUIProvider, Renderer } from "@json-render/react";
import { parsePageSpec } from "@broccoli/web-sdk/pages";

import { PAGE_REGISTRY } from "./pageRegistry";
import { PageSpecRefusal } from "./pageSpecRefusal";

type Props = { spec: unknown };

/** The page drawn from its spec, read first; a spec the catalog refuses throws a `PageSpecRefusal`. */
export function CheckedPage({ spec }: Props) {
  const parsed = parsePageSpec(spec);
  // The boundary shows and logs it, as it does a component that fails to render.
  if (!parsed.spec) throw new PageSpecRefusal(`The page spec ${parsed.problem}`);
  return (
    <JSONUIProvider registry={PAGE_REGISTRY}>
      <Renderer spec={parsed.spec} registry={PAGE_REGISTRY} />
    </JSONUIProvider>
  );
}
