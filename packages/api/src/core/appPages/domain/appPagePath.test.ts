import { describe, expect, it } from "vitest";

import { parseAppPagePath, type PathSegment } from "../../../utils";
import { matchAddress } from "./appPagePath";

describe("parseAppPagePath", () => {
  it("reads static segments and params", () => {
    expect(parseAppPagePath("/assets/:asset")).toEqual([
      { kind: "static", text: "assets" },
      { kind: "param", name: "asset" },
    ]);
  });

  it.each([
    ["assets", "has a path that does not start with /"],
    [
      "/assets/",
      'has path segment "", which is neither lowercase letters, digits and dashes nor a :param',
    ],
    [
      "/Assets",
      'has path segment "Assets", which is neither lowercase letters, digits and dashes nor a :param',
    ],
    ["/:asset", "has a path that starts with a param"],
    ["/a/:x/:x", "names param :x twice in its path"],
    ["/a/b/c/d/e/f", "has a path of more than 5 segments"],
  ])("refuses %s", (path, problem) => {
    expect(parseAppPagePath(path)).toBe(problem);
  });
});

describe("matchAddress", () => {
  const page = (path: string) => ({ path, segments: parseAppPagePath(path) as PathSegment[] });
  const pages = [page("/assets/:asset"), page("/assets/new"), page("/items/:item")];

  it("prefers a static segment over a param", () => {
    expect(matchAddress(pages, "/assets/new")).toEqual({ page: pages[1], values: {} });
  });

  it.each(["/assets/new/", "/items/I-1/"])("ignores one trailing slash in %s", (address) => {
    expect(matchAddress(pages, address)).toEqual(matchAddress(pages, address.slice(0, -1)));
    expect(matchAddress(pages, address)).not.toBeNull();
  });

  it("decodes a param once", () => {
    expect(matchAddress(pages, "/assets/Van%20%2541")?.values).toEqual({ asset: "Van %41" });
  });

  it.each([
    ["/assets", "too few segments"],
    ["/assets/x/y", "too many segments"],
    ["/assets//", "an empty param"],
    [`/assets/${"x".repeat(201)}`, "a param over 200 characters"],
    [`/assets/${"%41".repeat(170)}`, "an address over 500 characters"],
    ["/assets/%E0%A4%A", "a broken escape"],
  ])("opens nothing for %s (%s)", (address) => {
    expect(matchAddress(pages, address)).toBeNull();
  });
});
