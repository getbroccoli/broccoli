import type { PageActionBinding, PageSpec } from "@getbroccoli/web-sdk/pages";

import type { CheckedAppPage } from "./checkAppPages";

/** Why the page that opens in this one's place cannot: its module lacks it, it takes params, or it gives way itself. */
export function opensFirstProblem(
  { opensFirst }: CheckedAppPage,
  pages: readonly CheckedAppPage[],
  paramsByPath: ReadonlyMap<string, readonly string[]>,
): string | null {
  if (!opensFirst) return null;
  const reason = navigateProblem({ page: opensFirst.page }, paramsByPath);
  if (reason) return `first ${reason}`;
  // Two pages giving way to each other would never open either.
  return pages.some(({ path, opensFirst: next }) => path === opensFirst.page && next)
    ? `first opens page ${opensFirst.page}, which opens another first`
    : null;
}

/** Why a button cannot do what it asks: open a page its module lacks or with other params, or call an action its module lacks. */
export function bindingsProblem(
  spec: PageSpec,
  paramsByPath: ReadonlyMap<string, readonly string[]>,
  registered: (action: string) => boolean,
): string | null {
  for (const [key, element] of Object.entries(spec.elements)) {
    for (const binding of Object.values(element.on ?? {})) {
      const reason = bindingProblem(binding, paramsByPath, registered);
      if (reason) return `element ${key} ${reason}`;
    }
  }
  return null;
}

function bindingProblem(
  binding: PageActionBinding,
  paramsByPath: ReadonlyMap<string, readonly string[]>,
  registered: (action: string) => boolean,
): string | null {
  if (binding.action === "navigate") return navigateProblem(binding.params, paramsByPath);
  if (binding.action !== "call" && binding.action !== "createRecord") return null;
  if (binding.action === "call" && !registered(binding.params.name)) {
    return `calls action ${binding.params.name}, which its module does not register`;
  }
  const { then } = binding.params;
  return then ? navigateProblem(then.navigate, paramsByPath) : null;
}

function navigateProblem(
  { page, params = {} }: { page: string; params?: Record<string, unknown> },
  paramsByPath: ReadonlyMap<string, readonly string[]>,
): string | null {
  const takes = paramsByPath.get(page);
  if (!takes) return `opens page ${page}, which its module does not declare`;
  const gives = Object.keys(params).sort();
  if (gives.join() === [...takes].sort().join()) return null;
  return `opens page ${page} with params ${gives.join(", ") || "none"}, but it takes ${takes.join(", ") || "none"}`;
}
