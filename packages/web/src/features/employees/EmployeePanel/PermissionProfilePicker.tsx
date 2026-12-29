import { CaretDown } from "@phosphor-icons/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { useDeactivatedProfiles, useModuleProfiles } from "@/features/invites";
import type { FieldEditorProps } from "@/features/records";
import { t } from "@/i18n";

import { toggleProfile } from "./employeeDraft";

type Props = FieldEditorProps;

/** Everyone has it; it shows checked and cannot be removed. */
const DEFAULT_PROFILE = "EMPLOYEE";

/**
 * An editor for a person's permissions: a menu with the default profile always on and a checkbox
 * per profile an admin may give, Admin then the modules' profiles with what each is for; the
 * owner's comes from owning the instance. The value is the whole set, comma-separated.
 */
export function PermissionProfilePicker({
  field,
  value,
  invalid,
  describedBy,
  onChange,
  onDone,
  onRevert,
}: Props) {
  const held = new Set(value.split(","));
  const deactivated = useDeactivatedProfiles();
  // A deactivated profile is offered only to whoever holds it, so they can remove it.
  const assignable = [{ id: "ADMIN", description: null }, ...(useModuleProfiles() ?? [])].filter(
    ({ id }) => !deactivated.has(id) || held.has(id),
  );

  return (
    <DropdownMenu
      defaultOpen={!invalid}
      onOpenChange={(open, { reason }) => {
        if (open) return;
        if (reason === "escape-key") onRevert();
        else onDone();
      }}
    >
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={`${field.label}: ${field.format(value)}`}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className="w-full justify-between font-normal"
          >
            <span className="truncate">{field.format(value)}</span>
            <CaretDown aria-hidden className="text-muted-foreground" />
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuCheckboxItem checked disabled title={t("people.panel.permissionProfile.base")}>
          {field.format(DEFAULT_PROFILE)}
        </DropdownMenuCheckboxItem>
        {assignable.map(({ id, description }) => (
          <DropdownMenuCheckboxItem
            key={id}
            checked={held.has(id)}
            onCheckedChange={(checked: boolean) => onChange(toggleProfile(value, id, checked))}
          >
            <span className="flex flex-col">
              {field.format(id)}
              {description && <span className="text-muted-foreground">{description}</span>}
            </span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
