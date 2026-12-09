import { UserSwitch } from "@phosphor-icons/react";
import { DropdownMenuItem } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { useActAs } from "./useActAs";

type Props = {
  person: { id: string; firstName: string; lastName: string };
};

/** "Act as" in a person's ⋯ menu: Broccoli then opens Today as them. */
export function ActAsMenuItem({ person }: Props) {
  // A toast, since the menu closes on the click and takes this item with it.
  const { change: start, pending } = useActAs(person);
  return (
    <DropdownMenuItem disabled={pending} onClick={() => start()}>
      <UserSwitch size={14} />
      <span className="truncate">
        {t("actingAs.menu", { name: `${person.firstName} ${person.lastName}` })}
      </span>
    </DropdownMenuItem>
  );
}
