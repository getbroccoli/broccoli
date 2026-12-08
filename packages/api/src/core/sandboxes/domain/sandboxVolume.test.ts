import { expect, it } from "vitest";
import { budgetedSandboxRoom } from "./sandboxVolume";

const GiB = 1024 ** 3;

it("subtracts used bytes, one GiB and ten percent rounded down from the volume", () => {
  expect(budgetedSandboxRoom(4 * GiB, GiB)).toBe(1_717_986_919);
});

it("offers zero bytes when usage and headroom exceed the volume", () => {
  expect(budgetedSandboxRoom(4 * GiB, 3 * GiB)).toBe(0);
});
