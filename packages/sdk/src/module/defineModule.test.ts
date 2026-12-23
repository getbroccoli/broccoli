import { expectTypeOf, it } from "vitest";

import type { Records } from "../records";
import {
  defineModule,
  type ModuleCreateDependencies,
  type ModuleOptionDeclarations,
  type ModuleOptionsReader,
  type SetupPart,
} from "./index";

it("types records and options on an unannotated create", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      create: ({ records, options }) => {
        expectTypeOf(records).toEqualTypeOf<Records>();
        expectTypeOf(options).toEqualTypeOf<ModuleOptionsReader>();
        return { name: "acme.probe" };
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

it("keeps the declared option types on the contribution", () => {
  const defined = defineModule({
    id: "acme.probe",
    version: "0.0.0",
    sdkRange: "^0.1.0",
    dependsOn: ["records"],
    create: ({ options }) => {
      expectTypeOf(options).toEqualTypeOf<ModuleOptionsReader>();
      return {
        name: "acme.probe",
        options: { label: "Probe", declared: optionDeclarations },
      };
    },
  });
  expectTypeOf(defined.dependsOn).toEqualTypeOf<readonly string[]>();
  type Contribution = ReturnType<typeof defined.create>;
  expectTypeOf<Contribution["options"]["declared"]>().toEqualTypeOf<typeof optionDeclarations>();
  expectTypeOf<Contribution["options"]["declared"]["prefix"]["kind"]>().toEqualTypeOf<"text">();
});

it("types a provider export the module declares", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.summary",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["acme.lookup"],
      create: ({ "acme.lookup": lookup }: ModuleCreateDependencies & { "acme.lookup": Lookup }) => {
        void lookup;
        expectTypeOf<(typeof lookup)["describe"]>().toEqualTypeOf<(id: string) => string>();
        return { name: "acme.summary" };
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

it("accepts a fixture call that passes only the named handles", () => {
  const defined = defineModule({
    id: "acme.probe",
    version: "0.0.0",
    sdkRange: "^0.1.0",
    dependsOn: ["lookup"],
    create: ({ records, lookup }: { records: Records; lookup: Lookup }) => {
      void records;
      void lookup;
      return { name: "acme.probe" };
    },
  });
  expectTypeOf(defined.dependsOn).toEqualTypeOf<readonly string[]>();
  expectTypeOf<Parameters<typeof defined.create>>().toEqualTypeOf<
    [{ records: Records; lookup: Lookup }]
  >();
});

it("refuses a misspelt handle beside a literal dependency list", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      create: ({
        // @ts-expect-error `recrods` is not a handle Broccoli passes.
        recrods,
      }) => {
        void recrods;
        return { name: "acme.probe" };
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses a misspelt handle when the dependency list is a string array", () => {
  const dependsOn: string[] = ["records"];
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn,
      create: ({
        // @ts-expect-error `recrods` is not a handle Broccoli passes.
        recrods,
      }) => {
        void recrods;
        return { name: "acme.probe" };
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses a provider the module does not declare", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.summary",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      // @ts-expect-error `lookup` is not in `dependsOn`.
      dependsOn: ["records"],
      create: ({ lookup }: ModuleCreateDependencies & { lookup: Lookup }) => {
        void lookup;
        return { name: "acme.summary" };
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses an unknown contribution key beside a valid name", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      create: () => ({
        name: "acme.probe",
        // @ts-expect-error `appPgaes` is not a contribution key.
        appPgaes: [],
      }),
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses a misspelt parts key beside a valid one", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      create: () => ({
        name: "acme.probe",
        parts: {
          setup,
          // @ts-expect-error `demoo` is not a parts key.
          demoo: setup,
        },
      }),
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses a misspelt parts key on its own", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      create: () => ({
        name: "acme.probe",
        parts: {
          // @ts-expect-error `demoo` is not a parts key.
          demoo: setup,
        },
      }),
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses an unknown key beside a misspelt parts key", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      // @ts-expect-error The contribution has an unknown key.
      create: () => {
        const contribution = {
          name: "acme.probe",
          parts: { demoo: setup },
          appPgaes: [],
        };
        return contribution;
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses a contribution value of the wrong type", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      create: () => ({
        // @ts-expect-error `name` must be a string.
        name: 1,
      }),
    }),
  ).returns.toExtend<{ id: string }>();
});

it("refuses an unknown key on a contribution held in a variable", () => {
  expectTypeOf(() =>
    defineModule({
      id: "acme.probe",
      version: "0.0.0",
      sdkRange: "^0.1.0",
      dependsOn: ["records"],
      // @ts-expect-error The contribution has an unknown key.
      create: () => {
        const contribution = { name: "acme.probe", appPgaes: [] };
        return contribution;
      },
    }),
  ).returns.toExtend<{ id: string }>();
});

const optionDeclarations = {
  prefix: { kind: "text", label: "Prefix", default: "AB" },
} as const satisfies ModuleOptionDeclarations;

const setup = {
  key: "probe",
  prepare: () => () => Promise.resolve(),
} satisfies SetupPart;

type Lookup = { describe(id: string): string };
