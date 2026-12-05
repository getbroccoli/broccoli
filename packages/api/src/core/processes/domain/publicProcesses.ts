import type { ProcessDeclaration, ManualTrigger, ManualVisibility } from "@broccoli/sdk/processes";
import type { PageComponent, PagePropsOf, PageSpec } from "@broccoli/web-sdk/pages";

/** Requests one address may make to one public process a minute: a person filling in a form a few times. */
export const PUBLIC_REQUESTS_PER_ADDRESS_PER_MINUTE = 30;

/** Requests one public process takes a minute from every address together, so a flood stays bounded. */
export const PUBLIC_REQUESTS_PER_PROCESS_PER_MINUTE = 300;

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
 * Why a public process's page steps could show someone something they may not see, worded to
 * follow "process <key> ": a step given to an assignee, or a page with an element that reads
 * records. Null when none, or when the process is not public.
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
    const element = Object.entries(pages.get(step.page)!.spec.elements).find(
      ([, { type, props }]) => !(READS_NOTHING[type] as (props: unknown) => boolean)(props),
    );
    if (element) {
      return `step ${step.key} shows page ${step.page}, whose element ${element[0]} reads records, which a public page may not`;
    }
  }
  return null;
}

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
    Text: () => true,
    Button: (props) => !props.requires,
    RecordForm: () => false,
    InputForm: () => true,
    RecordList: () => false,
    RecordDetail: () => false,
    Field: () => false,
    Status: () => false,
    TaskList: () => false,
  };

/** Whether the entry is an HTTPS origin alone, with a plain host name: what `frame-ancestors` may list. */
function isHttpsOrigin(entry: string): boolean {
  if (!URL.canParse(entry)) return false;
  const url = new URL(entry);
  return url.protocol === "https:" && url.origin === entry && HOST_NAME.test(url.hostname);
}

/** Letters, digits and hyphens in dot-separated labels: no wildcard and no address literal. */
const HOST_NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;
