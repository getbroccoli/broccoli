import type { ProcessDeclaration, ManualTrigger, ManualVisibility } from "@broccoli/sdk/processes";
import {
  type InputKind,
  MAX_INPUT_LENGTHS,
  type PageComponent,
  type PagePropsOf,
  type PageSpec,
} from "@broccoli/web-sdk/pages";

import { type CheckedPageStep, type CheckedStep, inputsOf } from "./pageSteps";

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
 * Why a public process's page steps could show someone something they may not see, worded to
 * follow "process <key> ": a step given to an assignee, a page with an element that reads
 * records, or inputs too long for one request. Null when none, or when the process is not public.
 */
export function publicPagesProblem(
  { trigger, steps }: ProcessDeclaration,
  pages: ReadonlyMap<string, { spec: PageSpec }>,
  checked: readonly CheckedStep[],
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
  return publicRequestProblem(checked);
}

/**
 * Why a public process's pages could ask for more than one request carries, worded to follow
 * "process <key> ": a page whose inputs, at their longest, with what earlier steps returned, do
 * not fit. Null when they fit.
 */
function publicRequestProblem(steps: readonly CheckedStep[]): string | null {
  const fits = steps.every(
    (step) => !("page" in step) || largestRequestBytes(step, steps) <= MAX_PUBLIC_REQUEST_BYTES,
  );
  return fits ? null : "has inputs that at their longest do not fit one public request";
}

/**
 * The longest body a result on the step's page can send, as the browser serializes it: each of
 * its inputs at its longest at its state path, the steps that can come before it with their
 * returned inputs at their longest, and the request's own fields at theirs.
 */
function largestRequestBytes(step: CheckedPageStep, steps: readonly CheckedStep[]): number {
  const before = stepsBefore(step.key, steps);
  const returned = steps.flatMap((each): [string, unknown][] =>
    "page" in each && before.has(each.key)
      ? [
          [
            each.key,
            { values: mapValues(each.values, ({ input }) => input && longest(input.kind)) },
          ],
        ]
      : [],
  );
  const state = { run: { subject: null }, me: null, steps: Object.fromEntries(returned) };
  for (const [path, { kind }] of inputsOf(step.page.spec)) setAt(state, path, longest(kind));
  const { visitorToken, result, website } = PUBLIC_RESULT_LIMITS;
  const request = {
    visitorToken: WORST.repeat(visitorToken),
    visit: Number.MAX_SAFE_INTEGER,
    result: WORST.repeat(result),
    state,
    website: WORST.repeat(website),
  };
  return Buffer.byteLength(JSON.stringify(request));
}

/** The character JSON writes longest, six bytes as `\u0000`. */
const WORST = "\u0000";

const longest = (kind: InputKind) => WORST.repeat(MAX_INPUT_LENGTHS[kind]);

/** The keys of the steps a visit of `key` can follow in one run: those it is reachable from, itself on a loop. */
function stepsBefore(key: string, steps: readonly CheckedStep[]): Set<string> {
  const byKey = new Map(steps.map((step) => [step.key, step]));
  const reaches = (from: string) => {
    const seen = new Set<string>();
    const queue = nextKeys(byKey.get(from)!);
    while (queue.length > 0) {
      const next = queue.pop()!;
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(...nextKeys(byKey.get(next)!));
    }
    return seen.has(key);
  };
  return new Set(steps.filter((step) => reaches(step.key)).map((step) => step.key));
}

function nextKeys(step: CheckedStep): string[] {
  const next = "page" in step ? Object.values(step.next) : [step.next];
  return next.filter((each) => each !== null);
}

function mapValues<V, W>(record: Readonly<Record<string, V>>, map: (value: V) => W) {
  return Object.fromEntries(Object.entries(record).map(([name, value]) => [name, map(value)]));
}

/** Writes the value at a JSON pointer, making each object on the way; own properties only. */
function setAt(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split("/").slice(1);
  let at = target;
  for (const [index, key] of keys.entries()) {
    const next = index === keys.length - 1 ? value : Object.hasOwn(at, key) ? at[key] : {};
    Object.defineProperty(at, key, {
      value: next,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    at = next as Record<string, unknown>;
  }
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
