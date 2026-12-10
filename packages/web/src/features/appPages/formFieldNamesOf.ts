import type { PageSpec } from "@getbroccoli/web-sdk/pages";

/** The fields the page's record forms and input forms write, which a refused value may name. */
export function formFieldNamesOf(spec: unknown): ReadonlySet<string> {
  const { elements } = (spec ?? {}) as Partial<PageSpec>;
  const names = new Set<string>();
  for (const element of Object.values(elements ?? {})) {
    if (element.type === "RecordForm") {
      for (const name of element.props.fields) names.add(name);
    }
    if (element.type === "InputForm") {
      for (const { name } of element.props.inputs) names.add(name);
    }
  }
  return names;
}
