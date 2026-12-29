import type { Policy } from "./timeOffOptions";
import { t } from "../i18n";

type Props = {
  /** What the owner picked while everyone was in the UK. */
  picked: Policy;
  /** What is selected instead. */
  selected: Policy | undefined;
};

/** Says that a holiday calendar outside the UK changed the Annual leave the owner had picked. */
export function UkOnlyPolicyNotice({ picked, selected }: Props) {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t("setup.timeOff.ukOnlyPolicy", {
        days: String(picked.daysForFiveDayWeek),
        selected: String(selected?.daysForFiveDayWeek),
      })}
    </p>
  );
}
