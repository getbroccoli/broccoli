import type { CodegenConfig } from "@graphql-codegen/cli";

import { codegenMappers } from "./src/codegen";

const config: CodegenConfig = {
  generates: {
    // Time off's resolver types, on the schema it extends: the API's own, without optional modules.
    "src/graphql/resolvers.gen.ts": {
      schema: ["node_modules/@getbroccoli/api/schema.gen.graphql", "src/**/*.graphql"],
      plugins: ["typescript", "typescript-resolvers"],
      config: {
        useTypeImports: true,
        strictScalars: true,
        enumsAsTypes: true,
        scalars: { Date: "string", DateTime: "Date", JSON: "unknown" },
        contextType: "@getbroccoli/sdk/graphql#GraphqlContext",
        mappers: codegenMappers,
      },
    },
  },
};

export default config;
