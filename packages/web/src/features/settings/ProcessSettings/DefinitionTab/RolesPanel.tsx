import { Button, Input, Label } from "@getbroccoli/web-sdk/ui";

import { EmployeeField } from "@/features/employees";
import { t } from "@/i18n";

import { addRole, type DefinitionDraft, type ProcessRole } from "../definition";
import { RemoveButton } from "../fields";

type Props = {
  definition: DefinitionDraft;
  onChange: (definition: DefinitionDraft) => void;
};

/** The responsibilities steps can go to, and who holds each. */
export function RolesPanel({ definition, onChange }: Props) {
  const { roles } = definition;
  const change = (index: number, role: ProcessRole) =>
    onChange({ ...definition, roles: roles.with(index, role) });
  return (
    <>
      <p className="text-[13px] text-muted-foreground">{t("processBuilder.roles.hint")}</p>
      {roles.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("processBuilder.roles.empty")}</p>
      )}
      {roles.map((role, index) => (
        <div key={role.key} className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <div className="grid grid-cols-[1fr_auto] items-end gap-1">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`role-${role.key}`}>{t("processBuilder.role.name")}</Label>
              <Input
                id={`role-${role.key}`}
                value={role.name}
                placeholder={t("processBuilder.role.namePlaceholder")}
                onChange={(event) => change(index, { ...role, name: event.target.value })}
              />
            </div>
            <RemoveButton
              name={role.name || t("processBuilder.role.unnamed")}
              onRemove={() => onChange({ ...definition, roles: roles.toSpliced(index, 1) })}
            />
          </div>
          <EmployeeField
            label={t("processBuilder.role.person")}
            employeeId={role.employeeId}
            onChange={(employeeId) => change(index, { ...role, employeeId })}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => onChange(addRole(definition))}
      >
        {t("processBuilder.role.add")}
      </Button>
    </>
  );
}
