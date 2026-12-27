import type { ProcessBuilderQuery } from "@/__generated__/graphql";

import { type DefinitionDraft, readDefinition } from "./definition";

export type BuilderProcess = NonNullable<ProcessBuilderQuery["process"]>;

/** What Save draft saves. */
export interface ProcessDraft {
  name: string;
  description: string;
  definition: DefinitionDraft;
}

export function draftOf({ name, description, definitionJson }: BuilderProcess): ProcessDraft {
  return { name, description, definition: readDefinition(definitionJson) };
}
