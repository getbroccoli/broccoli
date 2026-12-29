import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { expect, onTestFinished, test } from "vitest";

import { importRulesConfig } from "./importRules.js";

const RULE_ID = "broccoliImports/import-rules";

test("rejects an element that does not exist on disk", () => {
  const packageDir = packageWith([], { elements: { "src/missing": [] } });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: "src/missing" does not exist'),
  );
});

test("rejects a target that does not exist on disk", () => {
  const packageDir = packageWith(["src/billing"], { elements: { "src/billing": ["src/missing"] } });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: "src/missing" does not exist'),
  );
});

test("rejects an existing target that is not an element", () => {
  const packageDir = packageWith(["src/billing", "src/payroll"], {
    elements: { "src/billing": ["src/payroll"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: "src/billing" lists "src/payroll", which is not an element'),
  );
});

test("accepts a target that is a layer folder of an element", () => {
  const packageDir = packageWith(["src/billing/db", "test/support"], {
    elements: { "src/billing": [], "test/support": ["src/billing/db"] },
    layers: { db: [] },
  });

  expect(() => importRulesConfig(packageDir)).not.toThrow();
});

test("rejects a pattern that matches no element", () => {
  const packageDir = packageWith(["src/billing"], {
    elements: { "src/billing": ["src/core/*"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: "src/billing" lists "src/core/*", which matches no element'),
  );
});

test("rejects a single-file element inside a folder element", () => {
  const packageDir = packageWith(["src/billing"], {
    elements: { "src/billing": [], "src/billing/report": [] },
  });
  writeFileSync(join(packageDir, "src/billing/report.ts"), "export const report = true;");

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: "src/billing/report" is a file inside element "src/billing"'),
  );
});

test("rejects a layer that lists an unknown layer", () => {
  const packageDir = packageWith(["src/billing/app"], {
    elements: { "src/billing": [] },
    layers: { app: ["missing"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: layer "app" lists "missing", which is not a layer'),
  );
});

test("rejects a cycle between elements", () => {
  const packageDir = packageWith(["src/billing", "src/payroll"], {
    elements: { "src/billing": ["src/payroll"], "src/payroll": ["src/billing"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    /import cycle: (?=.*src\/billing)(?=.*src\/payroll)/,
  );
});

test("rejects a cycle formed through a pattern", () => {
  const packageDir = packageWith(["src/billing", "src/payroll"], {
    elements: { "src/billing": ["src/*"], "src/payroll": ["src/billing"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    /import cycle: (?=.*src\/billing)(?=.*src\/payroll)/,
  );
});

test("accepts an element whose pattern also matches itself", () => {
  const packageDir = packageWith(["src/core/db", "src/core/logger"], {
    elements: { "src/core/db": ["src/core/*"], "src/core/logger": [] },
  });

  expect(() => importRulesConfig(packageDir)).not.toThrow();
});

test("rejects a cycle that appears when layers are expanded", () => {
  const packageDir = packageWith(["src/billing/domain", "src/billing/db"], {
    elements: { "src/billing": [] },
    layers: { domain: ["db"], db: ["domain"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    /import cycle: (?=.*src\/billing\/domain)(?=.*src\/billing\/db)/,
  );
});

test("allows test support to import an element whose tests use it", () => {
  const packageDir = packageWith(["src/billing", "test/support"], {
    elements: { "src/billing": [], "test/support": ["src/billing"] },
    testsMayImport: { "src/billing": ["test/support"] },
  });

  expect(() => importRulesConfig(packageDir)).not.toThrow();
});

test("refuses a static import of a refused package", () => {
  const messages = lintImports('import "@getbroccoli/payroll";');

  expect(messages).toMatchObject([
    {
      ruleId: RULE_ID,
      message: 'importRules.json refuses "@getbroccoli/payroll" in this package.',
    },
  ]);
});

test("refuses a literal dynamic import of a refused package subpath", () => {
  const messages = lintImports('export const load = () => import("@getbroccoli/payroll/reports");');

  expect(messages).toMatchObject([
    {
      ruleId: RULE_ID,
      message: 'importRules.json refuses "@getbroccoli/payroll/reports" in this package.',
    },
  ]);
});

test("lets an element import a refused package its own allow list names", () => {
  const messages = lintImports(
    `
      import "@getbroccoli/payroll/reports";
      export const load = () => import("@getbroccoli/payroll/reports");
    `,
    payrollReportsRules,
  );

  expect(messages).toEqual([]);
});

test("still refuses that package in an element whose allow list does not name it", () => {
  const messages = lintImports(
    'export const load = () => import("@getbroccoli/payroll/reports");',
    payrollReportsRules,
    "src/payroll/index.ts",
  );

  expect(messages).toMatchObject([
    {
      ruleId: RULE_ID,
      message: 'importRules.json refuses "@getbroccoli/payroll/reports" in this package.',
    },
  ]);
});

test("refuses an import type of a refused package", () => {
  const messages = lintImports('export type Report = import("@getbroccoli/payroll").Report;');

  expect(messages).toMatchObject([
    {
      ruleId: RULE_ID,
      message: 'importRules.json refuses "@getbroccoli/payroll" in this package.',
    },
  ]);
});

test("allows static and dynamic imports of an unlisted package", () => {
  const messages = lintImports(`
    import "@getbroccoli/payroll-tools";
    export const load = () => import("@getbroccoli/payroll-tools");
  `);

  expect(messages).toEqual([]);
});

test("refuses a static import of a package the element does not list", () => {
  const messages = lintImports('import "lodash";', billingPackageRules);

  expect(messages).toMatchObject([packageRefusal("lodash", "src/billing")]);
});

test("refuses a type-only import of a package the element does not list", () => {
  const messages = lintImports('import type { Api } from "@getbroccoli/api";', billingPackageRules);

  expect(messages).toMatchObject([packageRefusal("@getbroccoli/api", "src/billing")]);
});

test("refuses a Node built-in the element does not list", () => {
  const messages = lintImports('import "node:path";', billingPackageRules);

  expect(messages).toMatchObject([packageRefusal("node:path", "src/billing")]);
});

test("allows listed packages and subpaths matching a listed pattern", () => {
  const messages = lintImports(
    `
      import "@getbroccoli/sdk";
      import "@getbroccoli/sdk/db";
      import "node:fs";
      import "zod";
    `,
    billingPackageRules,
  );

  expect(messages).toEqual([]);
});

test("applies the package allow list inside the element's layer folders", () => {
  const messages = lintImports('import "lodash";', billingPackageRules, "src/billing/app/index.ts");

  expect(messages).toMatchObject([packageRefusal("lodash", "src/billing")]);
});

test("applies the package allow list to the element's tests", () => {
  const messages = lintImports(
    'import "lodash";',
    billingPackageRules,
    "src/billing/billing.test.ts",
  );

  expect(messages).toMatchObject([packageRefusal("lodash", "src/billing")]);
});

test("allows an element without a package allow list to import any package", () => {
  const messages = lintImports('import "lodash";', billingPackageRules, "src/payroll/index.ts");

  expect(messages).toEqual([]);
});

test("rejects a package allow list for a path that is not an element", () => {
  const packageDir = packageWith(["src/billing", "src/payroll"], {
    elements: { "src/billing": [] },
    allowedPackages: { "src/payroll": ["zod"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error('importRules.json: allowedPackages lists "src/payroll", which is not an element'),
  );
});

test("refuses a test-only package outside the element's tests", () => {
  const messages = lintImports('import "vitest";', billingTestPackageRules);

  expect(messages).toMatchObject([packageRefusal("vitest", "src/billing")]);
});

test("allows a test-only package in the element's tests", () => {
  const messages = lintImports(
    'import "vitest";',
    billingTestPackageRules,
    "src/billing/billing.test.ts",
  );

  expect(messages).toEqual([]);
});

test("rejects test packages for an element without a package allow list", () => {
  const packageDir = packageWith(["src/billing"], {
    elements: { "src/billing": [] },
    allowedTestPackages: { "src/billing": ["vitest"] },
  });

  expect(() => importRulesConfig(packageDir)).toThrow(
    new Error(
      'importRules.json: allowedTestPackages lists "src/billing", which has no allowedPackages',
    ),
  );
});

test("allows a listed element through its index and refuses its inner files", () => {
  const messages = lintElements('import "../payroll";\nimport "../payroll/rates";');

  expect(messages).toMatchObject([importRefusal("../payroll/rates", 2)]);
});

test("refuses an element the list does not name, a file in no element and a test file", () => {
  const messages = lintElements(
    'import "../tax";\nimport "../../notes.json";\nimport "./billing.test";',
  );

  expect(messages).toMatchObject([
    importRefusal("../tax", 1),
    importRefusal("../../notes.json", 2),
    importRefusal("./billing.test", 3),
  ]);
});

test("lets a package read its own manifests, but not another package's", () => {
  const messages = lintElements(
    'import "../../package.json";\nimport "../../broccoli-module.json";\nimport "../payroll/package.json";',
  );

  expect(messages).toMatchObject([importRefusal("../payroll/package.json", 3)]);
});

test("lets an element's tests import what testsMayImport lists for them", () => {
  const messages = lintElements('import "../tax";', "src/billing/billing.test.ts");

  expect(messages).toEqual([]);
});

test("refuses every kind of dependency node", () => {
  const messages = lintElements(
    `
      export { tax } from "../tax";
      export type Tax = typeof import("../tax");
      export const load = () => import(\`../tax\`);
      export const tax = require("../tax" as string);
    `,
  );

  expect(messages.map(({ line }) => line)).toEqual([2, 3, 4, 5]);
});

test("reports a file outside every element", () => {
  const messages = lintElements('import "./billing";', "src/loose.ts");

  expect(messages).toMatchObject([
    { ruleId: RULE_ID, message: expect.stringContaining("has no element for this file") },
  ]);
});

const payrollReportsRules = {
  refusedPackages: ["@getbroccoli/payroll", "@getbroccoli/payroll/**"],
  allowedPackages: { "src/billing": ["@getbroccoli/payroll"], "src/payroll": ["zod"] },
};

const billingPackageRules = {
  layers: { app: [] },
  allowedPackages: { "src/billing": ["@getbroccoli/sdk", "@getbroccoli/sdk/*", "node:fs", "zod"] },
};

const billingTestPackageRules = {
  ...billingPackageRules,
  allowedTestPackages: { "src/billing": ["vitest"] },
};

function packageRefusal(source, element) {
  return {
    ruleId: RULE_ID,
    message: `importRules.json does not allow the package "${source}" in "${element}". If this import is intended, add it to allowedPackages["${element}"], or to allowedTestPackages["${element}"] when only its tests use it.`,
  };
}

function importRefusal(source, line) {
  return {
    ruleId: RULE_ID,
    line,
    message: expect.stringContaining(`does not allow "${source}" here`),
  };
}

function lintElements(code, filename = "src/billing/index.ts") {
  const packageDir = packageWith(["src/billing", "src/payroll", "src/tax"], {
    elements: { "src/billing": ["src/payroll"], "src/payroll": [], "src/tax": [] },
    testsMayImport: { "src/billing": ["src/tax"] },
  });
  for (const file of [
    "billing/billing.test.ts",
    "payroll/index.ts",
    "payroll/rates.ts",
    "tax/index.ts",
  ]) {
    writeFileSync(join(packageDir, "src", file), "export {};");
  }
  for (const file of [
    "package.json",
    "broccoli-module.json",
    "notes.json",
    "src/payroll/package.json",
  ]) {
    writeFileSync(join(packageDir, file), "{}");
  }
  return new Linter({ cwd: packageDir }).verify(
    code,
    [...importRulesConfig(packageDir), { languageOptions: { parser: tseslint.parser } }],
    join(packageDir, filename),
  );
}

function lintImports(
  code,
  rules = { refusedPackages: ["@getbroccoli/payroll", "@getbroccoli/payroll/**"] },
  filename = "src/billing/index.ts",
) {
  const packageDir = packageWith(["src/billing/app", "src/payroll"], {
    elements: { "src/billing": [], "src/payroll": [] },
    ...rules,
  });
  return new Linter({ cwd: packageDir }).verify(
    code,
    [...importRulesConfig(packageDir), { languageOptions: { parser: tseslint.parser } }],
    join(packageDir, filename),
  );
}

function packageWith(folders, rules) {
  const packageDir = mkdtempSync(join(tmpdir(), "import-rules-"));
  onTestFinished(() => rmSync(packageDir, { recursive: true, force: true }));
  for (const folder of folders) mkdirSync(join(packageDir, folder), { recursive: true });
  writeFileSync(join(packageDir, "importRules.json"), JSON.stringify(rules));
  return packageDir;
}
