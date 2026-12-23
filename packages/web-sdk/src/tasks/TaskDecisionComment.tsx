import { t } from "../copy";
import { MAX_COMMENT_LENGTH } from "./maxCommentLength";

type Props = {
  value: string;
  /** The requester's first name, for the placeholder. */
  forName: string | null;
  required: boolean;
  disabled: boolean;
  onChange: (comment: string) => void;
};

/** The comment on a whole decision, beside its items' reasons. */
export function TaskDecisionComment({ value, forName, required, disabled, onChange }: Props) {
  const optional = forName
    ? t("tasks.decision.commentPlaceholder", { name: forName })
    : t("tasks.decision.commentOptional");
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{t("tasks.decision.comment")}</span>
      <textarea
        value={value}
        maxLength={MAX_COMMENT_LENGTH}
        required={required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        placeholder={required ? t("tasks.decision.commentRequired") : optional}
        rows={2}
        className="resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </label>
  );
}
