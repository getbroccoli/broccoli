type Props = {
  text: string;
  /** The part of `text` to bold; translations keep it whole, so it splits the sentence once. */
  bold: string;
};

/** A translated sentence with one of its parts in bold, such as "Live runs **Broccoli 0.9.2**." */
export function BoldPart({ text, bold }: Props) {
  const [before, after] = text.split(bold);
  return (
    <>
      {before}
      <b className="font-medium">{bold}</b>
      {after}
    </>
  );
}
