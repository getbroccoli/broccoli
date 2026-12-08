import { expect, it, vi } from "vitest";
import { slotReadoutTransport } from "./slotReadoutTransport";

it("refuses more than 64 KiB of UTF-8 before opening a readout connection", async () => {
  const { transport, dial } = readout();
  const deadline = { deadlineAt: Number.MAX_SAFE_INTEGER, signal: new AbortController().signal };
  const payload = "é".repeat(32 * 1024) + "x";

  await expect(transport.postGraphql!("run", payload, deadline)).rejects.toThrow("too large");
  expect(dial).not.toHaveBeenCalled();
});

it("refuses an expired deadline before opening a readout connection", async () => {
  const { transport, dial } = readout();
  const deadline = { deadlineAt: 0, signal: new AbortController().signal };

  await expect(transport.postGraphql!("run", "{}", deadline)).rejects.toThrow();
  expect(dial).not.toHaveBeenCalled();
});

it("passes the relay signal to the dialer at the 64 KiB limit", async () => {
  const { transport, dial } = readout();
  const deadline = { deadlineAt: Number.MAX_SAFE_INTEGER, signal: new AbortController().signal };

  await expect(transport.postGraphql!("run", "x".repeat(64 * 1024), deadline)).rejects.toThrow();
  expect(dial.mock.calls[0]?.[0]).toBe(deadline.signal);
});

it("passes the exact relay signal to the credential reader before dialing", async () => {
  const reader = vi.fn<(signal?: AbortSignal) => Promise<string | null>>().mockResolvedValue(null);
  const { transport, dial } = readout(reader);
  const deadline = { deadlineAt: Number.MAX_SAFE_INTEGER, signal: new AbortController().signal };

  await expect(transport.postGraphql!("run", "{}", deadline)).rejects.toThrow();
  expect(reader.mock.calls[0]?.[0]).toBe(deadline.signal);
  expect(dial).not.toHaveBeenCalled();
});

it("refuses an already aborted relay before dialing", async () => {
  const { transport, dial } = readout();
  const deadline = { deadlineAt: Number.MAX_SAFE_INTEGER, signal: AbortSignal.abort() };

  await expect(transport.postGraphql!("run", "{}", deadline)).rejects.toThrow();
  expect(dial).not.toHaveBeenCalled();
});

function readout(
  readSlotCredential: (signal?: AbortSignal) => Promise<string | null> = () =>
    Promise.resolve("test"),
) {
  const dial = vi
    .fn<(signal: AbortSignal) => Promise<never>>()
    .mockRejectedValue(new Error("Test dial stopped"));
  const transport = slotReadoutTransport({ createConnection: dial }, readSlotCredential);
  return { transport, dial };
}
