import { DiscardPrompt } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import type { ExpensePartsFragment } from "../__generated__/graphql";
import { BackLink } from "../BackLink";
import { FieldProblems } from "../fieldProblem";
import { SaveNote } from "../SaveNote";
import type { useAutosave } from "../useAutosave";

import { ExpenseActions } from "./ExpenseActions";
import { ExpenseClaimState } from "./ExpenseClaimState";
import { ExpenseLayoutHeader } from "./ExpenseLayout";
import { isClaimable } from "./lockedReason";

type Props = {
  expense: ExpensePartsFragment;
  title: string;
  /** Why the fields can't change; without one they save by themselves. */
  locked: string | undefined;
  autosave: Omit<ReturnType<typeof useAutosave>, "change">;
  children: ReactNode;
};

/** The page around the fields of an expense without a receipt: its title, whether its changes are saved and its actions. */
export function AutosavedExpense({ expense, title, locked, autosave, children }: Props) {
  return (
    <>
      <DiscardPrompt unsaved={autosave.unsaved} saving={autosave.keepsOnLeaving} />
      <ExpenseLayoutHeader
        back={<BackLink kind="expenses" employeeId={expense.employeeId} />}
        title={title}
        subtitle={<ExpenseClaimState expense={expense} />}
        note={!locked && <SaveNote save={autosave} />}
        actions={
          isClaimable(expense) && (
            <ExpenseActions expense={expense} claimBlocked={autosave.unsaved} />
          )
        }
      />
      <div {...autosave.fieldEvents}>
        <FieldProblems value={autosave.problems}>{children}</FieldProblems>
      </div>
    </>
  );
}
