import { toast } from "sonner";

import { t } from "@/i18n";

import { actAs } from "./actingAsApi";
import { useActingAsChange } from "./useActingAsChange";

type Person = { id: string; firstName: string; lastName: string };

/** Starts acting as the person, with a toast for each way it can fail. */
export function useActAs(person: Person) {
  const name = `${person.firstName} ${person.lastName}`;
  return useActingAsChange(async () => {
    const result = await actAs(person.id);
    if (result === "notAllowed") toast.error(t("actingAs.notAllowed", { name }));
    if (result === "failed") toast.error(t("actingAs.startFailed", { name }));
    return result === "ok";
  });
}
