import { createRequire } from "node:module";

const nodeRequire = createRequire(import.meta.url);

/** The saxen events the ECB history reader uses. saxen ships no types. */
export interface XmlTagParser {
  on(event: "error", callback: (error: Error) => void): void;
  on(
    event: "openTag",
    callback: (name: string, attributes: () => Record<string, string>) => void,
  ): void;
  parse(xml: string): void;
}

/** A streaming XML parser. */
export function xmlParser(): XmlTagParser {
  const saxen = nodeRequire("saxen") as { Parser: new () => XmlTagParser };
  return new saxen.Parser();
}
