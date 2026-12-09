import { t } from "@/i18n";

type ModulePackage = { id: string; version: string };

/** Names the package under review that owns a module's page; `null` when no loaded package owns it. */
export function packageNotice(moduleId: string, packages: readonly ModulePackage[]): string | null {
  const found = packages.find(({ id }) => id === moduleId);
  if (!found) return null;
  return t("sandbox.package.notice", { module: found.id, version: found.version });
}

/** The banner's build: the release, then every package this start loaded with its version. */
export function bannerBuild(release: string, packages: readonly ModulePackage[]): string {
  if (packages.length === 0) return release;
  const named = packages.map(({ id, version }) => `${id} ${version}`).join(", ");
  return t("sandboxes.build.withPackages", { release, packages: named });
}
