type Props = { text: string; hint: string };

/** A file to export, with what it holds underneath. */
export function ExportEntryText({ text, hint }: Props) {
  return (
    <span className="flex flex-col items-start">
      <span className="whitespace-nowrap">{text}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </span>
  );
}
