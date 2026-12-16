import type { ModuleSetupPage } from "@getbroccoli/web-sdk/setup";
import { redirect } from "@tanstack/react-router";

import type { Mode, SetupStep } from "@/__generated__/graphql";
import { t } from "@/i18n";

/** The path of a setup page, or of Today once setup is done. */
export type SetupPath =
  | "/setup/company"
  | "/setup/start"
  | "/setup/ai"
  | "/setup/import"
  | "/setup/import/review"
  | ModuleSetupPage["path"]
  | "/setup/who"
  | "/setup"
  | "/setup/ready"
  | "/";

interface PageDefinition {
  id: string;
  title: string;
  path: SetupPath;
  /** The server's setup step the page belongs to. */
  step: SetupStep;
  /** A later server step at which the owner may still come back to the page. */
  reopensAt?: SetupStep;
}

interface StepDefinition {
  id: string;
  title: string;
  /** The pages of a step that has more than one, in order. */
  pages: readonly PageDefinition[];
}

const OWNER = {
  id: "owner",
  title: t("setup.owner.title"),
  path: "/setup",
  step: "OWNER",
} as const satisfies PageDefinition;
const COMPANY = {
  id: "company",
  title: t("setup.company.title"),
  path: "/setup/company",
  step: "COMPANY",
  reopensAt: "IMPORT",
} as const satisfies PageDefinition;
const START = {
  id: "start",
  title: t("setup.start.step"),
  path: "/setup/start",
  step: "IMPORT",
} as const satisfies PageDefinition;
const AI = {
  id: "ai",
  title: t("setup.ai.title"),
  path: "/setup/ai",
  step: "IMPORT",
} as const satisfies PageDefinition;
const IMPORT = {
  id: "import",
  title: t("setup.import.gather"),
  path: "/setup/import",
  step: "IMPORT",
} as const satisfies PageDefinition;
const REVIEW = {
  id: "review",
  title: t("setup.review.title"),
  path: "/setup/import/review",
  step: "IMPORT",
} as const satisfies PageDefinition;
// Modules' own pages and Who come after Approve, so they belong to the server step of setup's last page.
const WHO_SELF_HOSTED = {
  id: "who",
  title: t("setup.who.step"),
  path: "/setup/who",
  step: "OWNER",
} as const satisfies PageDefinition;
const WHO_WITH_OWNER = { ...WHO_SELF_HOSTED, step: "READY" } as const satisfies PageDefinition;
// Gathering and review, and Setup AI before them, belong to the server's `import` step, until Approve.
const PEOPLE = {
  id: "people",
  title: t("setup.import.title"),
  pages: [IMPORT, REVIEW],
} as const satisfies StepDefinition;
const READY = {
  id: "ready",
  title: t("setup.ready.title"),
  path: "/setup/ready",
  step: "READY",
} as const satisfies PageDefinition;

/** Where setup ends: Today. */
const FINISHED: SetupPath = "/";

/**
 * Setup's pages depend on whether its last step creates an owner or uses the existing account,
 * on the setup pages of the modules the build runs, and on whether the approved import has any
 * people, as on the Fresh company path, or whether the owner chose the demo.
 */
export interface SetupFlow {
  mode: Mode;
  hasOwner: boolean;
  /** The approved import has no people, so the owner is alone and the import's and modules' pages never come up. */
  fresh: boolean;
  /** The demo opens straight from How to start, so only the pages before it are setup's. */
  demo?: boolean;
  /** The modules' own pages, after Approve and before Who, in order. */
  modulePages: readonly ModuleSetupPage[];
}

/** A setup page: a step's own page, one of its pages, or a module's page. */
export type SetupStepId = string;

export type StepState = "done" | "current" | "later";

export interface PageView {
  id: string;
  title: string;
  state: StepState;
}

export interface StepView extends PageView {
  /** The step's pages, shown while it is the current step. */
  pages: PageView[];
}

/** Each step and its pages with their state, seen from the current page. */
export function stepViews(current: SetupStepId, flow: SetupFlow): StepView[] {
  const steps = stepsOf(flow);
  const order = pagesOf(flow).map(({ id }) => id);
  const currentIndex = order.indexOf(current);
  const view = ({ id, title }: { id: string; title: string }, ids: string[]): PageView => ({
    id,
    title,
    state: stepState(
      ids.map((page) => order.indexOf(page)),
      currentIndex,
    ),
  });
  return steps.map((step) => {
    const pages = "pages" in step ? step.pages.map((page) => view(page, [page.id])) : [];
    return { ...view(step, pages.length ? pages.map(({ id }) => id) : [step.id]), pages };
  });
}

/** The first page of a server step, or Today once setup is done. */
export function setupStepPage(step: SetupStep, flow: SetupFlow): SetupPath {
  if (step === "DONE") {
    return FINISHED;
  }
  const page = pagesOf(flow).find((candidate) => candidate.step === step);
  if (!page) {
    throw new Error(`${flow.mode} setup has no page for the ${step} step`);
  }
  return page.path;
}

/** The page before `page`, when the owner may go back to it from there. */
export function previousPage(page: SetupStepId, flow: SetupFlow): SetupPath | undefined {
  const { current, previous } = pageWithPrevious(page, flow);
  if (!previous) {
    return undefined;
  }
  return isOpenAt(previous, current.step) || reopensReview(previous, current.step)
    ? previous.path
    : undefined;
}

/**
 * Whether Back from `page` must reopen the import review: the page before it belongs to the
 * import step, which Approve closed, and setup has moved on to a later step.
 */
export function backReopensReview(page: SetupStepId, flow: SetupFlow): boolean {
  const { current, previous } = pageWithPrevious(page, flow);
  return reopensReview(previous, current.step);
}

/** `page` and the page before it, so both Back helpers read the flow's order once. */
function pageWithPrevious(
  page: SetupStepId,
  flow: SetupFlow,
): { current: PageDefinition; previous: PageDefinition | undefined } {
  const pages = pagesOf(flow);
  const current = pageOf(page, flow);
  return { current, previous: pages[pages.findIndex(({ id }) => id === current.id) - 1] };
}

/** Whether Back from a page at `step` to `previous` must reopen the import step, which Approve closed. */
function reopensReview(previous: PageDefinition | undefined, step: SetupStep): boolean {
  return previous?.step === "IMPORT" && step !== "IMPORT";
}

/** The page after `page`, or Today after the last one. */
export function nextPage(page: SetupStepId, flow: SetupFlow): SetupPath {
  const pages = pagesOf(flow);
  const current = pageOf(page, flow);
  return pages[pages.findIndex(({ id }) => id === current.id) + 1]?.path ?? FINISHED;
}

/**
 * The gate of a setup page: sends a visitor who is neither signed in nor holding setup to
 * login, and anyone else to the page of the current step unless `page` is open at it.
 */
export function requireSetupPage<Me>(page: SetupStepId, { context, location }: Gate<Me>): void {
  if (!context.me && !context.holdsSetup) {
    throw loginRedirect(location.href);
  }
  const definition = pagesOf(context.setupFlow).find(({ id }) => id === page);
  if (!definition || !isOpenAt(definition, context.setupStep)) {
    throw redirect({ to: setupStepPage(context.setupStep, context.setupFlow), replace: true });
  }
}

/** The gate of the app itself: a signed-in user once setup is done. Returns them. */
export function requireFinishedSetup<Me>({ context, location }: Gate<Me>): Me {
  if (!context.me && !context.holdsSetup) {
    throw loginRedirect(location.href);
  }
  if (context.setupStep !== "DONE") {
    throw redirect({ to: setupStepPage(context.setupStep, context.setupFlow), replace: true });
  }
  // Setup ends by signing the new owner in, so only a signed-in user gets here.
  if (!context.me) {
    throw loginRedirect(location.href);
  }
  return context.me;
}

interface Gate<Me> {
  context: { me: Me | null; holdsSetup: boolean; setupStep: SetupStep; setupFlow: SetupFlow };
  location: { href: string };
}

function stepsOf({
  mode,
  hasOwner,
  fresh,
  demo,
  modulePages,
}: SetupFlow): readonly (PageDefinition | StepDefinition)[] {
  // On the Fresh company path, Start leads straight to the owner or ready page, so Back from
  // them must land on Start and reopen the review.
  const start = fresh ? { ...START, reopensAt: hasOwner ? "READY" : "OWNER" } : START;
  // The demo opens straight from How to start, so nothing after it belongs to setup.
  if (demo) {
    return [COMPANY, start];
  }
  // Fresh lists the pages the owner sees alone: no import, modules or Who page.
  if (fresh) {
    return hasOwner ? [COMPANY, start, READY] : [COMPANY, start, OWNER];
  }
  const importStep = mode === "SELF_HOSTED" ? [AI, PEOPLE] : [PEOPLE];
  const first = [COMPANY, start, ...importStep];
  const own = modulePages.map((page) => ({ ...page, step: hasOwner ? "READY" : "OWNER" }) as const);
  const who = [hasOwner ? WHO_WITH_OWNER : WHO_SELF_HOSTED];
  return hasOwner ? [...first, ...own, ...who, READY] : [...first, ...own, ...who, OWNER];
}

function pagesOf(flow: SetupFlow): readonly PageDefinition[] {
  const steps = stepsOf(flow);
  return steps.flatMap((step) => ("pages" in step ? step.pages : [step]));
}

function pageOf(page: SetupStepId, flow: SetupFlow): PageDefinition {
  const definition = pagesOf(flow).find(({ id }) => id === page);
  if (!definition) {
    throw new Error(`${flow.mode} setup has no ${page} page`);
  }
  return definition;
}

function isOpenAt(page: PageDefinition, step: SetupStep): boolean {
  return page.step === step || page.reopensAt === step;
}

/** Done once every page is behind the current one; current while one of them is it. */
function stepState(indexes: number[], currentIndex: number): StepState {
  if (indexes.includes(currentIndex)) {
    return "current";
  }
  return Math.max(...indexes) < currentIndex ? "done" : "later";
}

function loginRedirect(href: string) {
  const url = new URL(href, "http://localhost");
  if (keepsSearchQuery(url.pathname)) {
    return redirect({ to: "/login", search: { redirect: href }, replace: true });
  }
  url.searchParams.delete("q");
  url.searchParams.delete("after");
  return redirect({
    to: "/login",
    search: { redirect: `${url.pathname}${url.search}${url.hash}` },
    replace: true,
  });
}

/** Built-in lists whose own search keeps `q` and its cursor across sign-in. */
function keepsSearchQuery(pathname: string): boolean {
  return (
    pathname === "/people" ||
    pathname.startsWith("/people/") ||
    pathname === "/documents" ||
    pathname.startsWith("/documents/") ||
    pathname.startsWith("/setup/import")
  );
}
