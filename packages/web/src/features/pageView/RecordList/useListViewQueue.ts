import { useRef, useState } from "react";

/** Changes of a list's views, sent one after another. */
export interface ListViewQueue {
  /** Whether any is being sent or waits. */
  busy: boolean;
  run: <Result>(change: () => Promise<Result>) => Promise<Result>;
}

/** Runs the saves, resets and deletes of a list's views one at a time, so none undoes another. */
export function useListViewQueue(): ListViewQueue {
  const [waiting, setWaiting] = useState(0);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const run = async <Result>(change: () => Promise<Result>): Promise<Result> => {
    setWaiting((count) => count + 1);
    const result = last.current.then(change);
    last.current = result.catch(() => undefined);
    try {
      return await result;
    } finally {
      setWaiting((count) => count - 1);
    }
  };
  return { busy: waiting > 0, run };
}
