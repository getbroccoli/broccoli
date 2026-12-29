import type {
  ProcessDeclaration,
  ManualTrigger,
  ManualVisibility,
} from "@getbroccoli/sdk/processes";
import {
  longestInputStateOf,
  type PageComponent,
  type PagePropsOf,
  type PageSpec,
} from "@getbroccoli/web-sdk/pages";

/** Requests one address may make to one public process a minute: a person filling in a form a few times. */
export const PUBLIC_REQUESTS_PER_ADDRESS_PER_MINUTE = 30;

/** Requests one public process takes a minute from every address together, so a flood stays bounded. */
export const PUBLIC_REQUESTS_PER_PROCESS_PER_MINUTE = 300;

/** Most bytes a public request's body may hold: a page's inputs at their longest, well below a run's own value budget. */
export const MAX_PUBLIC_REQUEST_BYTES = 32 * 1024;

/** The longest a visitor's result request's own fields may be, beside its page's state; a honeypot needs only to show it was filled. */
export const PUBLIC_RESULT_LIMITS = { visitorToken: 100, result: 100, website: 100 } as const;

/** A public process's link as its module set it: who may frame it, and its request limits. */
export interface PublicLink {
  /** HTTPS origins that may show the link in a frame; none when empty. */
  embedFrom: string[];
  publicLimits: { requestsPerAddressPerMinute: number; requestsPerProcessPerMinute: number };
}

/**
 * Why a trigger's visibility or public link settings could not hold, worded to follow
 * "process <key> ": no visibility or an unknown one, settings on a process that is not public, an
 * origin that is not HTTPS alone, or a limit above Broccoli's. Null when none.
 */
export function publicLinkProblem(trigger: ManualTrigger): string | null {
  const { visibility, embedFrom, publicLimits } = trigger;
  if (visibility.length === 0 || !visibility.every((each) => Object.hasOwn(VISIBILITIES, each))) {
    return "must be visible in_app, public or both";
  }
  if (!visibility.includes("public")) {
    return embedFrom || publicLimits ? "has public link settings, but is not public" : null;
  }
  const origin = embedFrom?.find((entry) => !isHttpsOrigin(entry));
  if (origin !== undefined) {
    return `embeds from ${origin}, which is not an HTTPS origin such as https://acme.example`;
  }
  for (const [name, max] of Object.entries(BASELINES)) {
    const value = publicLimits?.[name as keyof typeof BASELINES];
    if (value !== undefined && !(Number.isInteger(value) && value >= 1 && value <= max)) {
      return `has public limit ${name} ${value}, which is not a whole number from 1 to ${max}`;
    }
  }
  return null;
}

/** The trigger's public link with Broccoli's limits where its module set none. */
export function publicLinkOf({
  embedFrom = [],
  publicLimits,
}: Pick<ManualTrigger, "embedFrom" | "publicLimits">): PublicLink {
  return {
    embedFrom: [...embedFrom],
    // Each by itself: a spread would let a limit set to undefined replace its baseline.
    publicLimits: {
      requestsPerAddressPerMinute:
        publicLimits?.requestsPerAddressPerMinute ?? BASELINES.requestsPerAddressPerMinute,
      requestsPerProcessPerMinute:
        publicLimits?.requestsPerProcessPerMinute ?? BASELINES.requestsPerProcessPerMinute,
    },
  };
}

/**
 * Why a public process's page steps could show someone something they may not see, or ask for more
 * than one request carries, worded to follow "process <key> ": a step given to an assignee, a page
 * with an element that reads records, a result code or inputs too long for one request. Null when
 * none, or when the process is not public.
 */
export function publicPagesProblem(
  { trigger, steps }: ProcessDeclaration,
  pages: ReadonlyMap<string, { spec: PageSpec }>,
): string | null {
  if (trigger.kind !== "manual" || !trigger.visibility.includes("public")) return null;
  for (const step of steps) {
    if (step.kind !== "page") continue;
    if (step.assignee) {
      return `step ${step.key} has an assignee, but a public process's pages are for its visitor`;
    }
    const { spec } = pages.get(step.page)!;
    const element = Object.entries(spec.elements).find(
      ([, { type, props }]) => !(READS_NOTHING[type] as (props: unknown) => boolean)(props),
    );
    if (element) {
      return `step ${step.key} shows page ${step.page}, whose element ${element[0]} reads records, which a public page may not`;
    }
    const code = step.results?.find((result) => result.length > PUBLIC_RESULT_LIMITS.result);
    if (code !== undefined) {
      return `step ${step.key} gives result ${code}, longer than the ${PUBLIC_RESULT_LIMITS.result} characters a public request carries`;
    }
    if (largestRequestBytes(spec) > MAX_PUBLIC_REQUEST_BYTES) {
      return `step ${step.key} shows page ${step.page}, whose inputs at their longest do not fit one public request of ${MAX_PUBLIC_REQUEST_BYTES / 1024} KiB`;
    }
  }
  return null;
}

/**
 * The longest body a result on the page can send: its inputs at their longest and the request's
 * own fields at theirs, each character one JSON writes longest, six bytes as `\u0000`.
 */
function largestRequestBytes(spec: PageSpec): number {
  const { visitorToken, result, website } = PUBLIC_RESULT_LIMITS;
  const request = {
    visitorToken: WORST.repeat(visitorToken),
    visit: Number.MAX_SAFE_INTEGER,
    result: WORST.repeat(result),
    state: longestInputStateOf(spec, WORST),
    website: WORST.repeat(website),
  };
  return Buffer.byteLength(JSON.stringify(request));
}

const WORST = "\u0000";

/** Every visibility, so a new one in the SDK fails to compile until startup accepts it. */
const VISIBILITIES = { in_app: true, public: true } satisfies Record<ManualVisibility, true>;

const BASELINES = {
  requestsPerAddressPerMinute: PUBLIC_REQUESTS_PER_ADDRESS_PER_MINUTE,
  requestsPerProcessPerMinute: PUBLIC_REQUESTS_PER_PROCESS_PER_MINUTE,
};

/**
 * Whether each component, with these props, reads nothing through the API: copy, inputs and
 * buttons only. Every component is listed, so a new one fails to compile until it is classified.
 */
const READS_NOTHING: { [Component in PageComponent]: (props: PagePropsOf<Component>) => boolean } =
  {
    Page: () => true,
    Section: () => true,
    Tabs: () => true,
    Tab: () => true,
    Text: () => true,
    Note: () => true,
    Button: (props) => !props.requires && !props.shownWhen,
    Menu: () => true,
    RecordForm: () => false,
    InputForm: () => true,
    RecordList: () => false,
    Progress: () => false,
    RecordDetail: () => false,
    Field: () => false,
    Status: () => false,
    Markdown: () => false,
    History: () => false,
    TaskList: () => false,
    Dialog: () => true,
    Attachments: () => false,
    Labels: () => false,
    RecordColour: () => false,
  };

/** Whether the entry is an HTTPS origin alone, with a plain host name: what `frame-ancestors` may list. */
function isHttpsOrigin(entry: string): boolean {
  if (!URL.canParse(entry)) return false;
  const url = new URL(entry);
  return url.protocol === "https:" && url.origin === entry && HOST_NAME.test(url.hostname);
}

/** Letters, digits and hyphens in dot-separated labels: no wildcard and no address literal. */
const HOST_NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;
