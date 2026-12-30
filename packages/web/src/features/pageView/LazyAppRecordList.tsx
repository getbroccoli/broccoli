import type { AppRecordListProps } from "@getbroccoli/web-sdk/records";
import { TableSkeleton } from "@getbroccoli/web-sdk/ui";
import { lazy, Suspense } from "react";

/** The app's record list, left out of the app's first load. */
export function LazyAppRecordList(props: AppRecordListProps) {
  return (
    <Suspense fallback={<TableSkeleton columns={props.columns.length} />}>
      <LoadedList {...props} />
    </Suspense>
  );
}

const LoadedList = lazy(async () => ({ default: (await import("./AppRecordList")).AppRecordList }));
