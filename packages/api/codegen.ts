import type { CodegenConfig } from "@graphql-codegen/cli";

import { codegenMappers as appPageMappers } from "./src/core/appPages/codegen";
import { codegenMappers as customFieldMappers } from "./src/core/customFields/codegen";
import { codegenMappers as moduleOffMappers } from "./src/core/moduleOff/codegen";
import { codegenMappers as moduleOptionMappers } from "./src/core/moduleOptions/codegen";
import { codegenMappers as recordMappers } from "./src/core/records/codegen";
import { codegenMappers as companyMappers } from "./src/modules/company/codegen";
import { codegenMappers as demoMappers } from "./src/modules/demo/codegen";
import { codegenMappers as documentMappers } from "./src/modules/documents/codegen";
import { codegenMappers as employeeMappers } from "./src/modules/employees/codegen";
import { codegenMappers as externalAgentMappers } from "./src/modules/externalAgents/codegen";
import { codegenMappers as importMappers } from "./src/modules/imports/codegen";
import { codegenMappers as mcpAgentMappers } from "./src/modules/mcpAgents/codegen";
import { codegenMappers as permissionMappers } from "./src/modules/permissions/codegen";
import { codegenMappers as sandboxMappers } from "./src/modules/sandboxes/codegen";
import { codegenMappers as slackMappers } from "./src/modules/slack/codegen";
import { codegenMappers as systemMappers } from "./src/modules/system/codegen";
import { codegenMappers as processMappers } from "./src/core/processes/codegen";
import { codegenMappers as taskMappers } from "./src/core/tasks/codegen";

/** Resolver types for `schema`, with each GraphQL type's resolvers taking its mapped parent. */
const resolverTypes = (schema: string[], mappers: Record<string, string>) => ({
  schema,
  plugins: ["typescript", "typescript-resolvers"],
  config: {
    useTypeImports: true,
    strictScalars: true,
    enumsAsTypes: true,
    scalars: { Date: "string", DateTime: "Date", JSON: "unknown" },
    contextType: "@getbroccoli/sdk/graphql#GraphqlContext",
    mappers,
  },
});

const config: CodegenConfig = {
  generates: {
    // The API's own modules' mappers meet only in this one generated file.
    "src/resolvers.gen.ts": resolverTypes(["src/**/*.graphql"], {
      ...appPageMappers,
      ...companyMappers,
      ...customFieldMappers,
      ...demoMappers,
      ...documentMappers,
      ...employeeMappers,
      ...externalAgentMappers,
      ...importMappers,
      ...mcpAgentMappers,
      ...moduleOffMappers,
      ...moduleOptionMappers,
      ...permissionMappers,
      ...processMappers,
      ...sandboxMappers,
      ...slackMappers,
      ...systemMappers,
      ...taskMappers,
      ...recordMappers,
    }),
    // The API's own schema, without the optional modules' SDL; they generate their resolver types against it.
    "schema.gen.graphql": { schema: ["src/**/*.graphql"], plugins: ["schema-ast"] },
  },
};

export default config;
