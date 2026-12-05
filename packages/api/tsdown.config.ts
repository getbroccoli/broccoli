import { defineConfig } from "tsdown";

export default defineConfig({
  // The package entry; the Excel and package manifest readers run as workers, loaded by URL rather
  // than imported; the external agent code command runs on its own inside the container.
  entry: [
    "src/index.ts",
    "src/externalAgentCode.ts",
    "src/utils/xlsxReader.ts",
    "src/modules/modulePackages/app/packageManifestWorker.ts",
  ],
  platform: "node",
  format: "esm",
  // Keep the source layout in dist, so paths resolved from import.meta.url still hold.
  unbundle: true,
  fixedExtension: false,
  sourcemap: true,
  // Modules read their SDL, shipped images such as demo avatars, the agent skill and the agent's
  // approval card from next to their code; the avatars' NOTICE travels with them.
  copy: [
    { from: "src/**/*.graphql", flatten: false },
    { from: "src/**/*.webp", flatten: false },
    { from: "src/modules/demo/avatars/NOTICE", flatten: false },
    { from: "src/modules/externalAgents/http/broccoliSetupSkill.md", flatten: false },
    { from: "src/modules/mcpAgents/mcp/approvalCard.html", flatten: false },
  ],
});
