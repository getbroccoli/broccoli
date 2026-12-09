import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { moduleSectionLabel } from "../moduleSectionLabel";
import { AllowedRow } from "./AllowedRow";

type OperationEntry = PermissionSettingsQuery["permissionProfiles"]["operations"][number];

type OperationSection = { module: string | null; entries: OperationEntry[] };

type Props = {
  profile: PermissionProfile | null;
  /** Every operation the editor offers, in the server's order: core ones first, then each module's. */
  operations: readonly OperationEntry[];
  /** The draft's allowed operations. */
  allowed: readonly string[];
  disabled: boolean;
  onToggle: (operation: string, allowed: boolean) => void;
  onReset: (operation: string) => void;
};

/** A profile's operations as an Allowed checkbox each, one section per module; a stored one no module offers any more is listed below them. */
export function AllowedSections({
  profile,
  operations,
  allowed,
  disabled,
  onToggle,
  onReset,
}: Props) {
  const codeProfile = {
    builtIn: profile?.builtIn ?? false,
    codeOperations: profile?.codeOperations ?? [],
  };
  return (
    <div className="flex flex-col gap-4">
      {sectionsOf(operations).map(({ module, entries }) => (
        <section key={module ?? "workspace"} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{sectionLabel(module)}</h3>
          <div className="divide-y divide-border rounded-xl border border-border">
            {entries.map((entry) => (
              <AllowedRow
                key={entry.key}
                entry={entry}
                operations={allowed}
                codeProfile={codeProfile}
                disabled={disabled}
                onToggle={(checked) => onToggle(entry.key, checked)}
                onReset={() => onReset(entry.key)}
              />
            ))}
          </div>
        </section>
      ))}
      {unavailableOperations(profile, operations).map((operation) => (
        <p key={operation} className="text-[13px] text-muted-foreground">
          {t("settings.permissions.fields.unavailable", { field: operation })}
        </p>
      ))}
    </div>
  );
}

/** The catalog's sections: the core one, then each module's, as the server orders them. */
function sectionsOf(operations: readonly OperationEntry[]): OperationSection[] {
  const sections: OperationSection[] = [];
  for (const entry of operations) {
    const last = sections.at(-1);
    if (last && last.module === entry.module) last.entries.push(entry);
    else sections.push({ module: entry.module, entries: [entry] });
  }
  return sections;
}

function sectionLabel(module: string | null): string {
  return module === null ? t("settings.permissions.section.workspace") : moduleSectionLabel(module);
}

/** The stored operations no module offers any more, which a save keeps and the editor can only show. */
function unavailableOperations(
  profile: PermissionProfile | null,
  operations: readonly OperationEntry[],
): string[] {
  const offered = new Set(operations.map(({ key }) => key));
  return (profile?.operations ?? []).filter((operation) => !offered.has(operation));
}
