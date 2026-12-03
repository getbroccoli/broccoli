import { fileURLToPath } from "node:url";

import type { Types } from "@graphql-codegen/plugin-helpers";

/**
 * Codegen outputs for a package's GraphQL documents in `folder`: typed documents, as the app,
 * the web SDK and each module generate them, so all read the API's types the same way.
 */
export function documentsOutput(folder: `${string}/`): Types.Config["generates"] {
  return {
    [folder]: {
      preset: "client",
      // Apollo Client's data masking replaces the preset's fragment masking.
      presetConfig: { fragmentMasking: false },
      config: {
        customDirectives: { apolloUnmask: true },
        inlineFragmentTypes: "mask",
        useTypeImports: true,
        enumsAsTypes: true,
        strictScalars: true,
        // Dates stay strings on the web; see docs/architecture.md §8.
        scalars: { Date: "string", DateTime: "string" },
      },
    },
  };
}

/**
 * Codegen outputs for the Apollo cache settings of the schema in `folder`: possible types,
 * namespace merge policies and connection types, which the app composes into its cache.
 */
export function cacheOutputs(folder: `${string}/`): Types.Config["generates"] {
  return {
    [`${folder}possible-types.ts`]: { plugins: ["fragment-matcher"] },
    [`${folder}type-policies.ts`]: { plugins: [TYPE_POLICIES_PLUGIN] },
  };
}

const TYPE_POLICIES_PLUGIN = fileURLToPath(new URL("typePolicies.ts", import.meta.url));
