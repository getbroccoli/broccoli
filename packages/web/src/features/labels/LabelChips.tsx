import { LabelChip } from "./LabelChip";

type Props = {
  ids: readonly string[];
};

export function LabelChips({ ids }: Props) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {ids.map((id) => (
        <LabelChip key={id} id={id} />
      ))}
    </span>
  );
}
