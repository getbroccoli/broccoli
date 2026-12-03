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

const config: CodegenConfig = {
  schema: "src/**/*.graphql",
  generates: {
    "src/core/graphql/resolvers.gen.ts": {
      plugins: ["typescript", "typescript-resolvers"],
      config: {
        useTypeImports: true,
        strictScalars: true,
        enumsAsTypes: true,
        scalars: { Date: "string", DateTime: "Date" },
        contextType: "@broccoli/sdk/graphql#GraphqlContext",
        // Each module owns its mappers; they meet only in this one generated file.
        mappers: {
          ...companyMappers,
          ...demoMappers,
          ...employeeMappers,
          ...externalAgentMappers,
          ...importMappers,
          ...mcpAgentMappers,
          ...processMappers,
          ...systemMappers,
          ...taskMappers,
          ...timeOffMappers,
          ...recordMappers,
        },
      },
    },
  },
};

export default config;
