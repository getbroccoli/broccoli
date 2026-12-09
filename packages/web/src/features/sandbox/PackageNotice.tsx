import { useRouteContext } from "@tanstack/react-router";

import { readModulePackages } from "@/modulePackages";

import { packageNotice } from "./sandboxPackageText";

type Props = { moduleId: string };

/** Above a module's page inside a sandbox: the package under review that the page comes from. */
export function PackageNotice({ moduleId }: Props) {
  const { mode } = useRouteContext({ from: "__root__" });
  const notice = mode === "SANDBOX" ? packageNotice(moduleId, readModulePackages()) : null;
  if (notice === null) return null;
  return (
    <p className="mb-4 inline-flex rounded-full bg-amber-100 px-3 py-1 text-[12.5px] text-amber-800">
      {notice}
    </p>
  );
}
