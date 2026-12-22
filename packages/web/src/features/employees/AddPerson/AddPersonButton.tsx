import { Plus } from "@phosphor-icons/react";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AddPersonDialog } from "./AddPersonDialog";

/** Adds one person by hand; only admins see it, and not while acting as someone. */
export function AddPersonButton() {
  const me = useRouteContext({ from: "/_authenticated", select: (context) => context.me });
  const [adding, setAdding] = useState(false);
  if (!me.operations.includes("MANAGE_WORKSPACE") || me.actingAs) return null;
  return (
    <>
      <Button onClick={() => setAdding(true)}>
        <Plus aria-hidden />
        {t("people.add.open")}
      </Button>
      {adding && <AddPersonDialog onClose={() => setAdding(false)} />}
    </>
  );
}
