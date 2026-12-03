import type { CodegenConfig } from "@graphql-codegen/cli";

import { codegenMappers as recordMappers } from "./src/core/records/codegen";
import { codegenMappers as companyMappers } from "./src/modules/company/codegen";
import { codegenMappers as demoMappers } from "./src/modules/demo/codegen";
import { codegenMappers as employeeMappers } from "./src/modules/employees/codegen";
import { codegenMappers as externalAgentMappers } from "./src/modules/externalAgents/codegen";
import { codegenMappers as importMappers } from "./src/modules/imports/codegen";
import { codegenMappers as mcpAgentMappers } from "./src/modules/mcpAgents/codegen";
import { codegenMappers as systemMappers } from "./src/modules/system/codegen";
import { codegenMappers as processMappers } from "./src/core/processes/codegen";
import { codegenMappers as taskMappers } from "./src/core/tasks/codegen";
import { codegenMappers as timeOffMappers } from "./src/modules/timeOff/codegen";

/** Resolver types for `schema`, with each GraphQL type's resolvers taking its mapped parent. */
const resolverTypes = (schema: string[], mappers: Record<string, string>) => ({
  schema,
  plugins: ["typescript", "typescript-resolvers"],
  config: {
    useTypeImports: true,
    strictScalars: true,
    enumsAsTypes: true,
    scalars: { Date: "string", DateTime: "Date" },
    contextType: "@broccoli/sdk/graphql#GraphqlContext",
    mappers,
  },
});

const config: CodegenConfig = {
  generates: {
    // The API's own modules' mappers meet only in this one generated file.
    "src/resolvers.gen.ts": resolverTypes(["src/**/*.graphql", "!src/modules/timeOff/**"], {
      ...companyMappers,
      ...demoMappers,
      ...employeeMappers,
      ...externalAgentMappers,
      ...importMappers,
      ...mcpAgentMappers,
      ...processMappers,
      ...systemMappers,
      ...taskMappers,
      ...recordMappers,
    }),
    // Time off's own, on the schema it extends: its types and the SDK's types of its hosts.
    "src/modules/timeOff/graphql/resolvers.gen.ts": resolverTypes(
      [
        "src/core/**/*.graphql",
        "src/modules/employees/**/*.graphql",
        "src/modules/timeOff/**/*.graphql",
      ],
      timeOffMappers,
    ),
  },
};

export default config;
