// Checks each export's API report of the package in the working directory against its built
// types, or with `--local` rewrites the reports. Run after `pnpm build`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Extractor, ExtractorConfig } from "@microsoft/api-extractor";

const packageDir = process.cwd();
const packageJsonPath = join(packageDir, "package.json");
const configPath = join(packageDir, "api-extractor.json");
const reportFolder = join(packageDir, "reports");
const localBuild = process.argv.includes("--local");

const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
// `@getbroccoli/web-sdk` reports as `web-sdk.<subpath>.api.md`.
const reportPrefix = packageJson.name.split("/").at(-1);

// A stylesheet export has no types to report.
const typedExports = Object.entries(packageJson.exports).flatMap(([subpath, target]) =>
  typeof target === "string" ? [] : [[subpath, target.types]],
);
const reportNames = typedExports.map(([subpath, types]) => {
  const reportName =
    subpath === "." ? reportPrefix : `${reportPrefix}${subpath.slice(1).replaceAll("/", ".")}`;
  const configObject = ExtractorConfig.loadFile(configPath);
  configObject.mainEntryPointFilePath = `<projectFolder>/${types}`;
  configObject.apiReport = { enabled: true, ...configObject.apiReport, reportFileName: reportName };
  const config = ExtractorConfig.prepare({
    configObject,
    configObjectFullPath: configPath,
    packageJsonFullPath: packageJsonPath,
  });
  if (!Extractor.invoke(config, { localBuild }).succeeded) process.exitCode = 1;
  return `${reportName}.api.md`;
});

// A report left behind by a removed export would still look like part of the contract.
const strayReports = readdirSync(reportFolder).filter(
  (file) => file.endsWith(".api.md") && !reportNames.includes(file),
);
if (strayReports.length > 0) {
  console.error(`Reports without a package export: ${strayReports.join(", ")}`);
  process.exitCode = 1;
}
