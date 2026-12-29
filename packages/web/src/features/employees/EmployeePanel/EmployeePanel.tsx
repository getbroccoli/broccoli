import { useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { DrawerPlaceholder, Sheet, SheetContent } from "@getbroccoli/web-sdk/ui";

import { EmployeePanelDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { EmployeeRecord } from "./EmployeeRecord";
import { listSearchOf } from "./employeePanelSearch";

type Props = {
  employeeId: string;
  /** Closes the panel; navigation asks first when there are unsaved changes. */
  onClose: () => void;
};

/** A person's panel over People: their details, edited in place, and their history. */
export function EmployeePanel({ employeeId, onClose }: Props) {
  const { data, error, loading, refetch } = useQuery(EmployeePanelDocument, {
    variables: { id: employeeId },
    // Settings can rename the terms the panel names; it reads them again each time it opens.
    fetchPolicy: "cache-and-network",
  });

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent aria-describedby={undefined}>
        {data?.employee ? (
          <EmployeeRecord key={data.employee.id} employee={data.employee} onClose={onClose} />
        ) : (
          <DrawerPlaceholder
            loading={loading}
            message={t(error ? "people.panel.loadError" : "people.panel.notFound")}
            onRetry={error && (() => void refetch())}
          >
            {!error && (
              <Link
                to="/people"
                search={listSearchOf}
                className="text-sm underline underline-offset-2"
              >
                {t("people.panel.backToPeople")}
              </Link>
            )}
          </DrawerPlaceholder>
        )}
      </SheetContent>
    </Sheet>
  );
}
