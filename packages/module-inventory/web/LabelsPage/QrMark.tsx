import { qrMatrix } from "../qrMatrix";

type Props = { value: string };

/** The QR code of `value`, drawn as one rectangle per dark module. */
export function QrMark({ value }: Props) {
  const matrix = qrMatrix(value);
  const size = matrix.length;
  return (
    <svg className="labels-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={value}>
      {matrix.flatMap((row, y) =>
        row.flatMap((dark, x) =>
          dark ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} /> : [],
        ),
      )}
    </svg>
  );
}
