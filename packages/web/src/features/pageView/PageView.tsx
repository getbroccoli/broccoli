import { CheckedPage, type PageActions } from "./CheckedPage";
import { PageFailureBoundary, type PageIds } from "./PageFailureBoundary";
import { PageScopeContext } from "./pageScope";

type Props = {
  /** The page's spec as the server sent it, read here before anything renders. */
  spec: unknown;
  /** The page's starting state as the server sent it. */
  state: unknown;
  /** Moves focus to the page's heading once it shows, as after moving on from another page. */
  focusHeading: boolean;
  /**
   * The page's kind and what its actions do: a process page gives the step a result, with the
   * page's state at that moment and the spec it was read as; an app page calls and moves.
   */
  actions: PageActions;
  ids: PageIds;
};

/** A page step's or app page's page, drawn from its spec over the page catalog; a page that fails shows "This page needs fixing". */
export function PageView({ ids: { path, ...ids }, ...page }: Props) {
  const scope = path ? { moduleId: ids.moduleId, path } : null;
  return (
    <PageFailureBoundary ids={ids}>
      <PageScopeContext value={scope}>
        <CheckedPage {...page} />
      </PageScopeContext>
    </PageFailureBoundary>
  );
}
