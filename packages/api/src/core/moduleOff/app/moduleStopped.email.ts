import type { EmailTemplate } from "../../../integrations/mail";
import type { ModuleOffRow } from "../domain";

type StoredStopReason = NonNullable<ModuleOffRow["reason"]>;

const REASON_LINES: Record<StoredStopReason, string> = {
  sdk_range_unmet: "It was built for an older Broccoli version.",
  migration_failed: "Its data update failed.",
  package_refused: "Its package can't be read.",
  start_failed: "It failed when Broccoli started it.",
};

/** Tells the owner a module stopped working and was turned off, with a link to Settings › Manage modules. */
export const MODULE_STOPPED_TEMPLATE: EmailTemplate<{
  moduleName: string;
  reason: StoredStopReason;
  modulesLink: string;
  recipient: string;
}> = {
  name: "module_stopped_working",
  render: ({ moduleName, reason, modulesLink, recipient }) => ({
    subject: `${moduleName} stopped working`,
    blocks: [
      { type: "heading", text: `${moduleName} stopped working` },
      {
        type: "paragraph",
        text: `${REASON_LINES[reason]} Broccoli turned it off; everything else keeps running.`,
      },
      {
        type: "button",
        label: "Open Settings › Manage modules",
        link: modulesLink,
        hint: "Try it again there once it is fixed.",
      },
      { type: "pasteLink", link: modulesLink },
    ],
    footer: `Sent to ${recipient}.`,
  }),
};
