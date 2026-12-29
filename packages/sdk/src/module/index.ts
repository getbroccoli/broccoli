// Public values.
export { defineModule, SDK_VERSION } from "./defineModule";
export { MENU_ICONS, type MenuIcon } from "./menuIcons";

// Public types.
export type {
  AppPageDeclaration,
  PageActionRegistration,
  PageActionResult,
  PageActionShownWhen,
} from "./appPages";
export type { ModuleDefinition } from "./defineModule";
export type { ModuleCreateDependencies } from "./moduleCreateDependencies";
export type {
  DemoPart,
  ModuleContribution,
  ModuleParts,
  ResetPart,
  SetupPart,
} from "./moduleContribution";
export type { ModuleDependencies, ModuleManifest, SecretBox } from "./moduleManifest";
export type {
  IntegerModuleOptionDeclaration,
  ModuleOptionDeclaration,
  ModuleOptionDeclarations,
  ModuleOptionsContribution,
  ModuleOptionsReader,
  ModuleOptionValues,
  TextModuleOptionDeclaration,
} from "./moduleOptions";
