import type { ProcessBuilderQuery } from "@/__generated__/graphql";

import { type DefinitionDraft, readDefinition } from "./definition";

export type BuilderProcess = NonNullable<ProcessBuilderQuery["process"]>;

/** The longest a process's name and description may be. */
export const NAME_MAX_LENGTH = 100;
export const DESCRIPTION_MAX_LENGTH = 2000;

/** What Save draft saves. */
export interface ProcessDraft {
  name: string;
  description: string;
  definition: DefinitionDraft;
}

export function draftOf({ name, description, definitionJson }: BuilderProcess): ProcessDraft {
  return { name, description, definition: readDefinition(definitionJson) };
}
