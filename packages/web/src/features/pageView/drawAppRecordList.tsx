import type { AppRecordListProps } from "@getbroccoli/web-sdk/records";

import { LazyAppRecordList } from "./LazyAppRecordList";

/** The app's record list as the app provides it to every module's screens. */
export const drawAppRecordList = (props: AppRecordListProps) => <LazyAppRecordList {...props} />;
