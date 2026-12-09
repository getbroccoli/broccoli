import { createHash } from "node:crypto";

export const REVIEW_BOOTSTRAP_SCRIPT = `
const handoff = location.hash.slice(1);
history.replaceState(null, "", "/sign-in?review=1");
async function redeem() {
  if (!/^[A-Za-z0-9_-]{43}$/.test(handoff)) throw new Error();
  const response = await fetch("/api/sandbox-review/redeem", {
    method: "POST",
    credentials: "same-origin",
    referrerPolicy: "same-origin",
    referrer: "",
    headers: {"content-type": "application/json", "x-sandbox-review": "1"},
    body: JSON.stringify({handoff}),
  });
  if (response.status !== 204) throw new Error();
  const channel = new BroadcastChannel("broccoli-sandbox-session");
  channel.postMessage("changed");
  channel.close();
  location.replace("/");
}
redeem().catch(() => {
  document.querySelector("p").textContent = "Open the sandbox again from Broccoli.";
});
`;

const scriptHash = createHash("sha256").update(REVIEW_BOOTSTRAP_SCRIPT).digest("base64");
export const REVIEW_BOOTSTRAP_CSP = `default-src 'none'; script-src 'sha256-${scriptHash}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;

export const REVIEW_BOOTSTRAP_HTML = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Open sandbox</title><p role="status">Opening sandbox…</p><script>${REVIEW_BOOTSTRAP_SCRIPT}</script></html>`;
