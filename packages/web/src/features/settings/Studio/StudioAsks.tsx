import { t } from "@/i18n";

import { StudioAsk } from "./StudioAsk";

const ASKS = ["studio.ask.issues", "studio.ask.bikes", "studio.ask.laptops"] as const;

type Props = {
  /** Whether each ask copies, once the agent is connected. */
  copyable: boolean;
};

/** Changes to ask an agent for; once it is connected, each one copies to paste into it. */
export function StudioAsks({ copyable }: Props) {
  return (
    <ul className="flex flex-col gap-2">
      {ASKS.map((key) => (
        <StudioAsk key={key} text={t(key)} copyable={copyable} />
      ))}
    </ul>
  );
}
