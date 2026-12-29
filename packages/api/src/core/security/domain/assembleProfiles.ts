import {
  type BuiltInProfile,
  type Grant,
  type ModuleProfile,
  type Operation,
  PERMISSION_PROFILES,
  type PermissionObject,
  type PermissionProfile,
  type ProfileDefinition,
  type ProfileDefinitions,
  type RecordAction,
} from "@getbroccoli/sdk/security";

import { checkEach, collectProblems, isNamespacedBy, moduleProblem } from "../../../utils";
import { declaredOperations, type GrantingModule } from "./declaredOperations";
import { MODULE_GRANTABLE_CORE_OBJECTS } from "./moduleCoreGrants";
import { ACTIONS, COVERED, isBuiltIn, parseDeclarations } from "./permissionDeclarations";

export { declaredOperations };

/** A field as a grant may name it: its module, the permission object of its records, and whether it is sensitive. */
export interface GrantableField {
  id: string;
  module: string;
  /** Null on records no permission object covers, such as tasks. */
  object: PermissionObject | null;
  sensitive: boolean;
}

/**
 * The built-in profiles with every module's grants added, then the modules' own profiles: `ADMIN`
 * gets every action on `all` on each module's own objects and every declared operation, and `OWNER`
 * holds the assembled Admin's grants and operations as well as its own. Throws, naming the module
 * and the grant, a grant of the wrong shape, for an unknown profile, keyed outside its module or
 * twice, naming a field that is not the module's own ordinary (`fields`) or sensitive
 * (`sensitiveFields`) field on the grant's object, updating sensitive fields without reading them,
 * or reaching further than the profile's built-in grants do; and, naming the module and the key, an
 * operation keyed outside its module, declared twice, or without a label or description; and,
 * naming the profile, a module profile that is malformed, keyed outside its module or twice, holds
 * operations or grants on anything but the module's own objects, or a core grant modules cannot
 * be given; its definition holds core grants after its own.
 */
export function assembleProfiles(
  modules: readonly GrantingModule[],
  fields: readonly GrantableField[],
): ProfileDefinitions {
  const added: Record<BuiltInProfile, Grant[]> = {
    EMPLOYEE: [],
    ADMIN: modules.flatMap(({ id, objects = [] }) => adminGrants(id, objects)),
    OWNER: [],
  };
  const moduleProfiles: Record<PermissionProfile, ProfileDefinition> = {};
  const problems = collectProblems();
  problems.check(() =>
    checkEach(modules, (module) =>
      addModuleDeclarations(module, { added, moduleProfiles, fields }),
    ),
  );
  const operations = problems.need(() => declaredOperations(modules));
  problems.throwIfAny();
  const adminOperations = [
    ...PERMISSION_PROFILES.ADMIN.operations,
    ...operations.map(({ key }) => key),
  ];
  const withAdded = (
    profile: BuiltInProfile,
    grants: readonly Grant[],
    operations: readonly Operation[],
  ) => ({
    ...PERMISSION_PROFILES[profile],
    grants: [...grants, ...added[profile]],
    operations,
  });
  const admin = withAdded("ADMIN", PERMISSION_PROFILES.ADMIN.grants, adminOperations);
  return {
    EMPLOYEE: withAdded(
      "EMPLOYEE",
      PERMISSION_PROFILES.EMPLOYEE.grants,
      PERMISSION_PROFILES.EMPLOYEE.operations,
    ),
    ADMIN: admin,
    OWNER: withAdded("OWNER", admin.grants, ownerOperations(adminOperations)),
    ...moduleProfiles,
  };
}

/** Adds the module's grants to the built-in profiles and its profiles to the others, checking each independently. */
function addModuleDeclarations(
  module: GrantingModule,
  into: {
    added: Record<BuiltInProfile, Grant[]>;
    moduleProfiles: Record<PermissionProfile, ProfileDefinition>;
    fields: readonly GrantableField[];
  },
): void {
  const { added, moduleProfiles, fields } = into;
  const declarations = parseDeclarations(module);
  const problems = collectProblems();
  problems.check(() =>
    checkEach(declarations.grants, ({ profile, ...grant }) => {
      checkGrant(module, profile, grant, { added, fields });
      added[profile].push(grant);
    }),
  );
  problems.check(() =>
    checkEach(declarations.profiles, (declared) => {
      checkProfile(module, declared, { declared: moduleProfiles, fields });
      const { key, label, description, grants, coreGrants = [] } = declared;
      moduleProfiles[key] = {
        builtIn: false,
        label,
        description,
        grants: [...grants, ...coreGrants],
        operations: [],
      };
    }),
  );
  problems.throwIfAny();
}

/** The owner's operations: the admin's, plus those only code gives the owner. */
function ownerOperations(admin: readonly Operation[]): Operation[] {
  const adminCode = PERMISSION_PROFILES.ADMIN.operations;
  return [
    ...admin,
    ...PERMISSION_PROFILES.OWNER.operations.filter((operation) => !adminCode.includes(operation)),
  ];
}

/** Every action on `all` on each of the module's own objects, once each. */
function adminGrants(moduleId: string, objects: readonly string[]): Grant[] {
  const own = new Set(objects.filter((object) => isNamespacedBy(moduleId, object)));
  return [...own].map((object) => ({
    key: `${object}.manage.all`,
    object: object as PermissionObject,
    actions: Object.keys(ACTIONS) as RecordAction[],
    scope: "all",
    fields: "*",
  }));
}

/** Refuses a module profile keyed outside its module or twice, or granting on anything but the module's own objects. */
function checkProfile(
  module: GrantingModule,
  profile: ModuleProfile,
  known: {
    declared: Readonly<Record<PermissionProfile, ProfileDefinition>>;
    fields: readonly GrantableField[];
  },
): void {
  const named = `profile ${profile.key}`;
  const name = profile.key.slice(module.id.length + 1);
  if (!isNamespacedBy(module.id, profile.key) || !/^[A-Z][A-Z0-9_]*$/.test(name)) {
    throw moduleProblem(module.id, `${named} must be keyed ${module.id}.<NAME>, NAME in capitals`);
  }
  if (Object.hasOwn(known.declared, profile.key)) {
    throw moduleProblem(module.id, `${named} is declared twice`);
  }
  const own = (module.objects ?? []).filter((object) => isNamespacedBy(module.id, object));
  const keys = new Set<string>();
  for (const grant of profile.grants) {
    const refuse = (reason: string) =>
      moduleProblem(module.id, `${named} grant ${grant.key} ${reason}`);
    checkProfileGrantKey(module.id, grant.key, keys, refuse);
    if (!own.includes(grant.object)) {
      throw refuse(`names object ${grant.object}, which is not one of the module's own objects`);
    }
    checkOnlyRecords(module, grant, `${named} grant ${grant.key}`);
    // Its own object has fields core's catalog never lists, so its profile may give every one of them.
    checkGrantFields(module.id, grant, known.fields, refuse, true);
  }
  for (const grant of profile.coreGrants ?? []) {
    const refuse = (reason: string) =>
      moduleProblem(module.id, `${named} core grant ${grant.key} ${reason}`);
    checkProfileGrantKey(module.id, grant.key, keys, refuse);
    checkCoreGrant(module.id, grant, known.fields, refuse);
  }
}

/** Refuses a profile grant keyed outside its module or repeated in the profile, remembering the key. */
function checkProfileGrantKey(
  moduleId: string,
  key: string,
  keys: Set<string>,
  refuse: (reason: string) => Error,
): void {
  if (!key.startsWith(`${moduleId}.`) || key === `${moduleId}.`) {
    throw refuse(`must be keyed ${moduleId}.<name>`);
  }
  if (keys.has(key)) throw refuse("is declared twice");
  keys.add(key);
}

/**
 * Refuses a core grant modules cannot be given. They get only reads: of bank details, and of
 * people for the module's own sensitive fields, which the grant must name.
 */
function checkCoreGrant(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
  refuse: (reason: string) => Error,
): void {
  if (!(MODULE_GRANTABLE_CORE_OBJECTS as readonly string[]).includes(grant.object)) {
    throw refuse(
      `names object ${grant.object}, which modules cannot be granted: only ${MODULE_GRANTABLE_CORE_OBJECTS.join(", ")}`,
    );
  }
  if (grant.actions.length === 0 || grant.actions.some((action) => action !== "read")) {
    throw refuse("may only read");
  }
  if (grant.onlyRecords !== undefined) throw refuse("narrows records by onlyRecords");
  const ofPeople = grant.object === "employee";
  if (grant.fields !== undefined || (!ofPeople && grant.sensitiveFields !== undefined)) {
    throw refuse("names fields");
  }
  if (ofPeople && !grant.sensitiveFields?.length) {
    throw refuse("reads people without naming the module's own sensitive fields");
  }
  checkGrantFields(moduleId, grant, fields, refuse);
}

function checkGrant(
  module: GrantingModule,
  profile: string,
  grant: Grant,
  known: {
    added: Record<BuiltInProfile, readonly Grant[]>;
    fields: readonly GrantableField[];
  },
): asserts profile is BuiltInProfile {
  const moduleId = module.id;
  const refuse = (reason: string) => moduleProblem(moduleId, `grant ${grant.key} ${reason}`);
  if (!isBuiltIn(profile)) {
    throw refuse(`names profile ${profile}, which is not a built-in profile`);
  }
  if (!grant.key.startsWith(`${moduleId}.`) || grant.key === `${moduleId}.`) {
    throw refuse(`must be keyed ${moduleId}.<name>`);
  }
  const builtIn = PERMISSION_PROFILES[profile].grants;
  const holds = (grants: readonly Grant[]) => grants.some(({ key }) => key === grant.key);
  // The owner holds Admin's grants too, so a key is taken across both.
  const sharing: BuiltInProfile[] = profile === "EMPLOYEE" ? ["EMPLOYEE"] : ["ADMIN", "OWNER"];
  const holder = holds(builtIn) ? profile : sharing.find((one) => holds(known.added[one]));
  if (holder) throw refuse(`is already a grant of ${holder}`);
  checkOnlyRecords(module, grant, `grant ${grant.key}`);
  checkGrantFields(moduleId, grant, known.fields, refuse);
  // A module owns its objects, so no built-in grant bounds what it gives on them.
  if (isNamespacedBy(moduleId, grant.object)) return;
  const beyond = grant.actions.find(
    (action) =>
      !builtIn.some(
        (held) =>
          held.object === grant.object &&
          held.actions.includes(action) &&
          held.onlyRecords === undefined &&
          COVERED[held.scope].includes(grant.scope),
      ),
  );
  if (beyond !== undefined) {
    throw refuse(
      `gives ${beyond} on ${grant.object} with scope ${grant.scope}, beyond what ${profile} holds`,
    );
  }
}

/** Refuses a narrowing that is not on the module's own object and registered property and values. */
function checkOnlyRecords(module: GrantingModule, grant: Grant, named: string): void {
  if (grant.onlyRecords === undefined) return;
  const moduleId = module.id;
  const refuse = (reason: string) => moduleProblem(moduleId, `${named} ${reason}`);
  const own = new Set((module.objects ?? []).filter((object) => isNamespacedBy(moduleId, object)));
  if (!own.has(grant.object)) {
    throw refuse(
      `narrows records by onlyRecords on ${grant.object}, which is not one of the module's own objects`,
    );
  }
  const property = module.properties?.[grant.object];
  if (!property) {
    throw refuse(`narrows records by onlyRecords on ${grant.object}, which registers no property`);
  }
  const keys = Object.keys(grant.onlyRecords);
  if (keys.length !== 1) {
    throw refuse("narrows records by onlyRecords, which must name one property");
  }
  if (keys[0] !== property.name) {
    throw refuse(`narrows records by onlyRecords on a property other than ${property.name}`);
  }
  if (!("values" in property)) {
    throw refuse(`narrows records by onlyRecords on live property ${property.name}`);
  }
  const values = grant.onlyRecords[keys[0]] ?? [];
  const registered = new Set(property.values.map(({ value }) => value));
  if (values.some((value) => !registered.has(value))) {
    throw refuse(
      `narrows records by onlyRecords to a value property ${property.name} does not register`,
    );
  }
}

/** Refuses a grant naming fields that are not the module's own, or writing sensitive fields it cannot read; `everyField` allows `"*"` for every ordinary field of the module's own object. */
function checkGrantFields(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
  refuse: (reason: string) => Error,
  everyField = false,
): void {
  const foreign = foreignField(moduleId, grant, fields, everyField);
  if (foreign) {
    throw refuse(
      `names field ${foreign.id}, which is not one of its own ${foreign.kind} fields on ${grant.object}`,
    );
  }
  // A writer who could not read the field would learn its value from whether a write changed it.
  if (
    grant.sensitiveFields?.length &&
    grant.actions.includes("update") &&
    !grant.actions.includes("read")
  ) {
    throw refuse("updates sensitive fields without reading them");
  }
}

/** The first field the grant names that is not the module's own of the kind its list takes on the grant's object. */
function foreignField(
  moduleId: string,
  grant: Grant,
  fields: readonly GrantableField[],
  everyField: boolean,
): { id: string; kind: "ordinary" | "sensitive" } | null {
  const isOwn = (fieldId: string, sensitive: boolean) =>
    fields.some(
      (field) =>
        field.id === fieldId &&
        field.module === moduleId &&
        field.object === grant.object &&
        field.sensitive === sensitive,
    );
  const ordinaryFields = grant.fields === "*" ? (everyField ? [] : ["*"]) : (grant.fields ?? []);
  const ordinary = ordinaryFields.find((id) => !isOwn(id, false));
  if (ordinary !== undefined) return { id: ordinary, kind: "ordinary" };
  const sensitive = (grant.sensitiveFields ?? []).find((id) => !isOwn(id, true));
  return sensitive === undefined ? null : { id: sensitive, kind: "sensitive" };
}
