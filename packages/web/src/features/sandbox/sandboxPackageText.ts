import { t } from "@/i18n";

type ModulePackage = { id: string; version: string };

/** Names the package under review that owns a module's page; `null` when no loaded package owns it. */
export function packageNotice(moduleId: string, packages: readonly ModulePackage[]): string | null {
  const found = packages.find(({ id }) => id === moduleId);
  if (!found) return null;
  return t("sandbox.package.notice", { module: found.id, version: found.version });
}

/** What the banner says the preview is: every package this start loaded, or else the release. */
export function bannerBuild(release: string, packages: readonly ModulePackage[]): string {
  if (packages.length === 0) return t("sandbox.banner.release", { release });
  return packages
    .map(({ id, version }) => t("sandbox.build.package", { module: id, version }))
    .join(" · ");
}
