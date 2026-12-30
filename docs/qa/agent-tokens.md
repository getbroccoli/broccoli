# QA: agent tokens

A manual check that a person without admin rights creates a scoped token in Settings › Personal tokens for an agent that runs unattended, that the agent uses it without a browser, that it reaches only the token's areas with the access given in each, that revoking it stops it at once, and that activity names it. Check at 1440 px and repeat the Personal tokens steps at 390 px. Never keep a token in evidence.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md), choosing "Fresh company", so time off is on with its defaults.
2. Invite a second person with only the Employee profile and accept the invite in another browser profile; use their session below. As the owner, People → them shows Annual leave with a balance.
3. Set `URL` to the address `pnpm dev` prints, and keep Mailpit open for the password reset.

## Calls with curl

With `TOKEN` set to the secret the panel shows:

```sh
call() {
  curl -s "$URL/api/mcp" -H "authorization: Bearer $TOKEN" \
    -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
    -d "$1"
}

call '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
call '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"who_am_i","arguments":{}}}'
```

## Create a token

- [ ] The person without admin rights opens Settings from the workspace menu: it holds only Personal › Personal tokens. The page shows **Create token** beside its title and "No tokens yet", whose "connect your agent" opens Your agent.
- [ ] Create token shows Name, Areas and Expires after; Areas lists Time off, People, Tasks, Module options and Sandboxes, none ticked; Expires after is 90 days, and Create token stays disabled until there is a name and an area.
- [ ] Above the fields it says the token acts as you with your rights at that moment, limited to the areas and access chosen, and stops on Revoke, on expiry and on a password reset. It suggests no chat prompts.
- [ ] Ticking an area shows its access on the same row, and no row moves: Time off and Module options offer Read only and Read and write, with Read only chosen; People and Tasks say "Read only"; Sandboxes says "Read and write". Unticking hides it.
- [ ] "Set all" is greyed until Time off or Module options is ticked. **Read and write** then changes only those two; People, Tasks, Sandboxes and unticked areas stay as they are. **Read only** changes them back.
- [ ] With the keyboard alone: Space ticks an area, Tab reaches its access, and the arrow keys change it.
- [ ] Name "Factory", tick Time off, choose Read and write, keep 90 days, Create token: "Copy Factory" shows the token once, its **Copy** button, named Copy token, copies it, and the example MCP config holds this address plus `/api/mcp` with `Authorization: Bearer <token>`, above "You will not see it again." and **Done**.
- [ ] Done: the list shows Factory with "Time off · Read and write", "Expires in 90 days" and "Never used"; the secret is gone, also after a reload.
- [ ] With no token calls yet, the page has no "Recent activity".
- [ ] As the owner, ticking Sandboxes shows a "Can publish" box under it, unticked; unticking Sandboxes takes it away and the token is made without it. A token made with it lists "Sandboxes · Read and write · Can publish", and "Can publish" stays beside Sandboxes when more areas follow. A person who is not the owner sees no such box.

## The token's calls

- [ ] `tools/list` lists `my_leave_balance`, `preview_leave`, `request_leave`, `who_am_i`, `list_labels` and `sandbox_module_guide`, and no other tool.
- [ ] `who_am_i` answers with the person, and `my_leave_balance` answers their Annual leave figures.
- [ ] `find_people` with `{"search":"Sam"}` answers 403 "This token does not reach employees.", and `tools/list` never listed it.
- [ ] `claude mcp add --transport http --header "Authorization: Bearer $TOKEN" broccoli $URL/api/mcp`, then `/mcp`, shows the same tools, and "Who am I in Broccoli?" names the person.
- [ ] With Personal tokens open, another `who_am_i` call appears at the top of "Recent activity" within a second with a soft tint that fades once over about 1.2 s; the hidden polite status line says "1 new call".
- [ ] After that call the token's row says "Last used just now", and a minute later "Last used today, 17:21", both without a reload. A call made while another page is open shows on the row when Personal tokens is opened again.
- [ ] Without a reload, Factory shows when it was last used. "Recent activity" lists the newest calls first, each with its plain action, a quiet eye tile and no status word for a read, its time and a Details button or a count button such as "2 calls". Rows name the token, such as "Factory". Your agent lists none of these calls, and a connected agent's calls do not show here. Opening Details on a successful read (`who_am_i`, `my_leave_balance`) shows the exact time to the second, the tool name and "Done". A refused call (such as `find_people`) is its own row marked "Not allowed" in ink, and its Details panel shows the exact time to the second, the tool name and "Not allowed", with no values. The successful-change row (green pencil, "Changed") is checked with the connected agent in [QA: connect your agent](connect-your-agent.md).
- [ ] `tools/list` has no `find_operations`, `run_read` or `run_write`, so a token can't send, import or read a file.

## Duplicate and revoke

- [ ] Create a second token named "factory": Create token answers "A live token already has this name.", and no second token appears.
- [ ] **Revoke** asks "Revoke Factory?" with "Factory is refused from its next call. Agents using it stop working."; **Cancel** keeps it.
- [ ] **Revoke**, then **Revoke** in the dialog: Factory leaves the list, and the next call with its secret answers 401.

## Different access per area

- [ ] As the owner, create "Mixed" with Time off on Read and write, Module options on Read only and People: the list shows "Time off · Read and write, Module options · Read only, People · Read only".
- [ ] With `TOKEN` set to Mixed's secret, `list_module_options` and `find_people` answer, `request_leave` is not refused for its access, and `update_module_options` answers 403 with `insufficient_scope`.

## Creator's rights

- [ ] As an admin who is not the owner, create "Admin" with Module options on Read and write. As the owner, take their admin profile away: with the same token, `update_module_options` answers "You can't change this module's settings.", and the token's row stays as it was. `find_people` with a token that omits People stays refused.

## Read only

- [ ] Create "Reporting", tick Time off, leave Read only, keep 90 days: the list shows it with "Time off · Read only" and "Never used".
- [ ] `my_leave_balance` answers with `TOKEN` set to Reporting's secret, while `request_leave` answers 403 with `insufficient_scope` in `WWW-Authenticate`; Reload shows the refused call as its own row marked "Not allowed", and its Details panel names the tool and the result word "Not allowed".
- [ ] Reload: every row names its token, "Reporting" or "Factory"; no call is credited to another token.

## GraphQL and sign-in

In the browser console, with Reporting's secret:

```js
await fetch("/api/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
  body: JSON.stringify({ query: "{ me { email } }" }),
}).then((response) => response.json());
```

- [ ] It answers 401 with a GraphQL `UNAUTHENTICATED` error, "Sign in to continue.", and no data.
- [ ] `fetch("/api/auth/get-session", { headers: { authorization: `Bearer ${secret}` } })` answers 401.

## Acting as the person

- [ ] As the owner, act as the person from People, as [acting as](act-as.md) does: Your agent shows "Stop acting as someone else to connect your agent.", Settings has no Personal tokens, and opening `/settings/tokens` leads elsewhere; stop acting.

## Password reset

- [ ] Reset the person's password by email as [email settings](email-settings.md#reset-password) does, and sign in with the new one: Personal tokens lists none.
- [ ] Reporting's next call answers 401.

## At 390 px

- [ ] **Create token** is full width below the description, without sideways scroll, and the dialog's fields scroll inside it with Create token reachable. A ticked area's choice takes its own line under the area's name, at full width; "Read only" of People stays on its line, at the right.
- [ ] The secret wraps or scrolls inside its box, and Copy and Done stay reachable.
- [ ] A token row wraps its name, areas with their access, expiry and last use without overflow, and Revoke stays reachable.
- [ ] "Recent activity" fits without sideways scroll; titles wrap to at most two lines, the time is in the meta line, and Details buttons are at least 44 px tall.

## Afterwards

- [ ] The API log has "Agent token created", "Agent token revoked", "Agent tokens revoked" (the password reset) and "Agent token refused" with the token id and reason, and "MCP call refused" with the tool and reason; none holds a secret.
