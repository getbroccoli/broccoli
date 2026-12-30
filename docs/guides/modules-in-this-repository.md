# Modules in this repository

For agents and people working in a Broccoli checkout. An agent that builds a module for a Broccoli installation, outside this repository, follows the module guide, [`packages/sdk/moduleGuide.md`](../../packages/sdk/moduleGuide.md). Broccoli serves it through the MCP tool `sandbox_module_guide` and at `/api/module-guide`. For the ideas behind modules, start with [What is a module?](../develop/index.md). The module guide's rules hold here too; this guide adds what differs in a checkout.

## A built-in module

- A built-in module is a workspace package, `packages/module-<name>`, such as [module-time-off](../../packages/module-time-off).
- Its dependencies are `@getbroccoli/sdk` as `workspace:*` and `zod`. Its dev dependencies are `@getbroccoli/config` and `@getbroccoli/web-sdk` as `workspace:*`, and `eslint`, `tsdown` and `typescript`, pinned to the versions `packages/module-time-off/package.json` pins. A module with GraphQL files also needs `@getbroccoli/api` as `workspace:*`, for the schema.
- Its `eslint.config.js` exports `moduleConfig(import.meta.dirname)` from `@getbroccoli/config/eslint`, which gives it every lint rule the built-in modules follow. Its `importRules.json` says what each folder may import.
- Tests follow [testing](../testing.md); [module-example](../../packages/module-example) is the test-only module for core features.

## The SDKs, the template and the module guide

- `.github/workflows/npm.yml` publishes `@getbroccoli/sdk`, `@getbroccoli/web-sdk` and `@getbroccoli/create-module` to npm after CI passes on `main`. A version already on npm is skipped, so bump a package's `version` to publish it. When another pull request merges with your version first, `pnpm sdk:renumber` merges `main` and gives yours the next one; it needs your work committed and `main` not merged yet.
- A change to an SDK's public API needs its API report: `pnpm --filter @getbroccoli/sdk api:update`, or the same for `@getbroccoli/web-sdk`. CI runs `api:check`.
- `packages/create-module/template` is the module that `npm create @getbroccoli/module` scaffolds. Keep its `package.json` ranges and manifest ranges on the SDK versions of this checkout. `packages/server/test/e2e/moduleTemplate.test.ts` packs the SDKs, scaffolds the template, builds its package and runs it.
- The module guide is written for an agent with npm and the MCP tools only: no paths in this repository and no `pnpm dev`. Point to the SDKs' exported types and the template's files. Broccoli fills `{{sdkVersion}}` and `{{webSdkVersion}}` when it serves the guide.

## Checking a module package

`pnpm dev` loads no module packages. Check a package on a built Broccoli started with it, as [module packages](../qa/module-packages.md) does, or in an agent sandbox as the module guide describes.
