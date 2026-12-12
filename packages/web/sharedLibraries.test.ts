import webSdk from "@getbroccoli/web-sdk/package.json" with { type: "json" };
import { expect, it } from "vitest";

import { importMapOf, sharedModuleId, sharedSpecifiers } from "./sharedLibraries";

it("shares React, Apollo, TanStack Router and every browser web SDK export", () => {
  const excluded = ["./CHANGELOG.md", "./codegen", "./package.json", "./styles.css"];
  const browserExports = Object.keys(webSdk.exports).filter((path) => !excluded.includes(path));

  expect(sharedSpecifiers(webSdk.exports)).toEqual([
    "react",
    "react/jsx-runtime",
    "@apollo/client",
    "@apollo/client/react",
    "@tanstack/react-router",
    ...browserExports.map((path) => "@getbroccoli/web-sdk" + path.slice(1)),
  ]);
});

it("maps only the shared libraries to their emitted chunk URLs", () => {
  const shared = sharedSpecifiers(webSdk.exports);
  const chunks = shared.map((specifier, index) => ({
    facadeModuleId: sharedModuleId(specifier),
    fileName: `assets/library-${index}.js`,
  }));

  const map = importMapOf([
    ...chunks,
    { facadeModuleId: "src/main.tsx", fileName: "assets/main.js" },
  ]);

  expect(map.imports).toEqual(
    Object.fromEntries(
      shared.map((specifier, index) => [specifier, `/assets/library-${index}.js`]),
    ),
  );
});
