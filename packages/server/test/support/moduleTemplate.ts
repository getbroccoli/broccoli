import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const packages = fileURLToPath(new URL("../../../", import.meta.url));

/** The paths of this checkout's packed SDKs. */
type SdkPacks = { sdk: string; webSdk: string };

/**
 * Scaffolds a module with the packed create-module, as `npm create @getbroccoli/module` does,
 * installs this checkout's built SDKs into it, then type-checks and packages it, in a scratch
 * directory owned by the caller.
 */
export function buildTemplatePackage(): {
  path: string;
  cwd: string;
  digest: string;
  sdkPacks: SdkPacks;
  [Symbol.dispose](): void;
} {
  const folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-template-"));
  try {
    const sdk = pack("sdk", folder.path);
    const webSdk = pack("web-sdk", folder.path);
    const createModule = pack("create-module", folder.path);
    execFileSync("tar", ["-xzf", createModule, "-C", folder.path]);
    const cwd = join(folder.path, "module");
    execFileSync(process.execPath, [join(folder.path, "package/index.mjs"), cwd]);
    // Appended, so any pnpm settings the template ships stay.
    appendFileSync(join(cwd, "pnpm-workspace.yaml"), overridesOf({ sdk, webSdk }));
    execFileSync("pnpm", ["install"], { cwd, stdio: ["ignore", "ignore", "inherit"] });
    execFileSync("pnpm", ["typecheck"], { cwd, stdio: ["ignore", "inherit", "inherit"] });
    const output = execFileSync("pnpm", ["--silent", "package"], { cwd, encoding: "utf8" });
    const result = /^(\/[^\n]+) (sha256:[0-9a-f]{64})\n$/.exec(output);
    if (!result) throw new Error("Template packaging did not print the archive path and digest.");
    return {
      path: result[1]!,
      cwd,
      digest: result[2]!,
      sdkPacks: { sdk, webSdk },
      [Symbol.dispose]: () => folder.remove(),
    };
  } catch (error) {
    folder.remove();
    throw error;
  }
}

/**
 * Generates documents, schema types and cache policies with the codegen CLI installed beside the
 * packed web SDK, as an outside author would, in a scratch directory owned by the caller.
 */
export function generateWithPackedCodegen(sdkPacks: SdkPacks): {
  documents: string;
  schemaTypes: string;
  policies: string;
  [Symbol.dispose](): void;
} {
  const folder = mkdtempDisposableSync(join(tmpdir(), "broccoli-codegen-"));
  try {
    writeFileSync(
      join(folder.path, "package.json"),
      JSON.stringify({
        name: "packed-codegen-smoke",
        private: true,
        type: "module",
        dependencies: {
          "@getbroccoli/web-sdk": `file:${sdkPacks.webSdk}`,
          graphql: "16.14.2",
          "@graphql-codegen/cli": "7.4.3",
          "@graphql-codegen/client-preset": "6.2.2",
          "@graphql-codegen/typescript": "6.1.0",
          "@graphql-codegen/fragment-matcher": "7.1.0",
          "@graphql-codegen/plugin-helpers": "7.4.2",
          "@graphql-typed-document-node/core": "3.2.0",
        },
      }),
    );
    // The web SDK depends on the SDK, whose version here may not be on npm yet.
    writeFileSync(join(folder.path, "pnpm-workspace.yaml"), overridesOf(sdkPacks));
    writeFileSync(
      join(folder.path, "schema.graphql"),
      `type Query {
  items: ItemConnection!
  desk: Desk!
}

type ItemConnection {
  edges: [ItemEdge!]!
}

type ItemEdge {
  node: Item!
}

type Item {
  id: ID!
}

type Desk {
  label: String!
}
`,
    );
    writeFileSync(
      join(folder.path, "query.graphql"),
      `query Items {
  items {
    edges {
      node {
        id
      }
    }
  }
}
`,
    );
    writeFileSync(
      join(folder.path, "codegen.ts"),
      `import type { CodegenConfig } from "@graphql-codegen/cli";
import { cacheOutputs, documentsOutput, schemaTypesOutput } from "@getbroccoli/web-sdk/codegen";

const config: CodegenConfig = {
  schema: "schema.graphql",
  documents: "query.graphql",
  generates: {
    ...documentsOutput("out/"),
    ...schemaTypesOutput("out/schema.ts"),
    ...cacheOutputs("out/"),
  },
};

export default config;
`,
    );
    execFileSync("pnpm", ["install"], { cwd: folder.path, stdio: ["ignore", "ignore", "inherit"] });
    execFileSync("pnpm", ["exec", "graphql-codegen", "--config", "codegen.ts"], {
      cwd: folder.path,
      stdio: ["ignore", "ignore", "inherit"],
    });
    return {
      documents: readFileSync(join(folder.path, "out/graphql.ts"), "utf8"),
      schemaTypes: readFileSync(join(folder.path, "out/schema.ts"), "utf8"),
      policies: readFileSync(join(folder.path, "out/type-policies.ts"), "utf8"),
      [Symbol.dispose]: () => folder.remove(),
    };
  } catch (error) {
    folder.remove();
    throw error;
  }
}

function pack(name: string, destination: string): string {
  const output = execFileSync("pnpm", ["pack", "--json", "--pack-destination", destination], {
    cwd: join(packages, name),
    encoding: "utf8",
  });
  return (JSON.parse(output) as { filename: string }).filename;
}

/** The pnpm settings that install the packed SDKs in place of the published ones. */
function overridesOf({ sdk, webSdk }: SdkPacks): string {
  return `\noverrides:\n  "@getbroccoli/sdk": "file:${sdk}"\n  "@getbroccoli/web-sdk": "file:${webSdk}"\n`;
}
