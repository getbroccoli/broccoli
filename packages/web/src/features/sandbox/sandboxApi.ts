/** Signs in with a sandbox link's one-time ticket; whether the sandbox took it. */
export async function signInWithTicket(ticket: string): Promise<boolean> {
  try {
    // The API answers a 303 to the app; following it here would only fetch the page.
    const response = await fetch("/api/auth/sandbox/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket }),
      redirect: "manual",
    });
    return response.type === "opaqueredirect";
  } catch {
    return false;
  }
}
