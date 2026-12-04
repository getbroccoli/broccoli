import { CheckedPage } from "./CheckedPage";
import { PageFailureBoundary, type PageIds } from "./PageFailureBoundary";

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
