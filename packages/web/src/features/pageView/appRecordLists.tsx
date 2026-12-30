import type { AppRecordLists } from "@getbroccoli/web-sdk/records";

import { recordListsRevision } from "@/apollo";

import { LazyAppRecordList } from "./LazyAppRecordList";

/** The app's record list as the app provides it to every module's screens. */
export const appRecordLists: AppRecordLists = {
  draw: (props) => <LazyAppRecordList {...props} />,
  readAgain: () => void recordListsRevision(recordListsRevision() + 1),
};
