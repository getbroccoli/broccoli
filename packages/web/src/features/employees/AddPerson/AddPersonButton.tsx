import { Plus } from "@phosphor-icons/react";
import { useRouteContext } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AddPersonDialog } from "./AddPersonDialog";

/** Adds one person by hand; shown to those who may, and not while acting as someone. */
export function AddPersonButton() {
  const me = useRouteContext({ from: "/_authenticated", select: (context) => context.me });
  const [adding, setAdding] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  if (!me.canAddPeople || me.actingAs) return null;
  return (
    <>
      <Button ref={buttonRef} onClick={() => setAdding(true)}>
        <Plus aria-hidden />
        {t("people.add.open")}
      </Button>
      {adding && <AddPersonDialog returnFocusRef={buttonRef} onClose={() => setAdding(false)} />}
    </>
  );
}
