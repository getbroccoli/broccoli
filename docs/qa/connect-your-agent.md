# QA: Connect your own agent

A manual check of connecting a person's own agent over MCP against a development stack. Claude and ChatGPT reach only a public HTTPS address; Claude Code and Codex work against `pnpm dev` on the same machine. For an agent that runs unattended, use [agent tokens](agent-tokens.md).

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md).
2. Invite a second person with only the Employee profile and accept the invite in another browser profile.

## Connect

- [ ] `claude mcp add --transport http broccoli $URL/api/mcp`, then `/mcp` in Claude Code, opens the browser on sign-in when signed out; signing in leads to "Allow Claude Code to act as you in Broccoli?" with the person's name and email.
- [ ] The Allow page lists "Your agent sees your company’s data that you can read in Broccoli, including in previews.", "It can change anything you can change in Broccoli.", "It asks for leave for you, or books it when you’d book it yourself." and "You can disconnect it at any time on Your agent."
- [ ] As the owner, connecting the same agent lists the same promises, then "As the owner, you can also ask it to build new parts of Broccoli. You try them in a private preview and choose what your team gets." after the module's bullet, and the employee's page never shows it.
- [ ] "Allow" returns to Claude Code, which shows Broccoli connected; asking "Who am I in Broccoli?" answers with the signed-in person.
- [ ] Asking it to find people lists the same people the People page shows that person, and searching by name narrows the list.
- [ ] "Cancel" returns to Claude Code, which reports that access was denied; nothing is connected.
- [ ] Waiting more than ten minutes on the Allow page, then "Allow", shows "This link has expired".
- [ ] "Not you?" signs out and shows sign-in; signing in as the other person asks them to allow the agent.
- [ ] Before any agent connects, Settings › Studio shows the same client tabs, steps and connection status as Your agent.

## Leave and tasks

As the Employee, with time off turned on, a manager set and Annual leave left:

- [ ] "How much annual leave do I have left?" answers with the same remaining and waiting days as the person's panel.
- [ ] "Ask for next Monday to Wednesday off, half day on Wednesday" first shows the days, the total (2.5 days) and the balance after, and asks to confirm; nothing is saved before the confirmation.
- [ ] After confirming, the agent says it is waiting for approval; the person's panel shows the days waiting, and the manager's My tasks has "…'s Annual leave, …".
- [ ] Asking for the same days again is refused as a clash; no second request appears.
- [ ] Sickness (No approval) is booked straight away: on the calendar at once, and the manager gets no task.
- [ ] "What do I need to do?" lists the person's tasks with links that open them in Broccoli.
- [ ] Your agent shows "Checked your leave", "Worked out a leave request" and "Listed your tasks · N found" as reads with a quiet eye tile and no status word, and "Asked for leave" as a change with a green pencil tile and "Changed"; never dates or names.

## Files

As the owner, with a coding agent (Claude Code or Codex) connected to read and write. Use the sample files of [record attachments](record-attachments.md#sample-files) and a CSV of people or items in which one row has a problem.

- [ ] "Attach plan.pdf to I-1" adds the file to the record; the agent runs one `curl` command, and the command shows no ticket among the arguments of the running process.
- [ ] "Add plan.pdf to Ana's documents", "Set my photo to diagram.png" and "Use diagram.png as the company logo" each show in the app without another step.
- [ ] "Import items.csv into Items" reads the columns, reviews the rows and names the row with a problem before it creates anything; after the import the list shows the same records as importing that file in the web app.
- [ ] "Download Ana's contract" saves `broccoli-<file name>` in the agent's folder, and the file opens.
- [ ] A PDF over 10 MB sent to a document is refused with "This file is larger than 10 MB."
- [ ] Running a used command again answers "This link has expired or was already used.", and no second file appears.
- [ ] Ask for an upload command without running it, then press Disconnect on Your agent. Running the command answers the same sentence, and nothing is stored.
- [ ] Connected to read only, the agent downloads a file and can't upload one.
- [ ] Recent activity lists the operations by name, never a file name.

With a chat app (Claude or ChatGPT) connected to read and write:

- [ ] Pasting a short CSV and asking to import it creates the records without a command to run.
- [ ] "Show me the receipt on this record" shows a small PNG or JPEG in the chat.

## Approving from the chat

On a public address, as the manager. Each case below needs its own waiting request: ask for new days as the employee first.

- [ ] In Claude (web or desktop) and ChatGPT, "Anything for me to approve?" shows a card with the request's title, who asked, the due date and its facts, a comment box and Reject and Approve.
- [ ] Reject with an empty comment asks for a comment; with "Clashes with the release week." it shows "You chose Reject — Clashes with the release week.", and the employee's request is rejected with that reason.
- [ ] Approve shows "You chose Approve." on the card; the employee's balance moves and the calendar shows the leave.
- [ ] "Just approve it", naming the request: the agent approves it as the person, and the decision reads as theirs in the request's history.
- [ ] A card left open for an hour hides its buttons by itself and says "This card has expired. Ask your agent to show it again."
- [ ] Dark mode follows the chat app's theme; the card reads well at phone width.
- [ ] In Claude Code or Codex, "Anything for me to approve?" lists the requests with their links; nothing is decided until the person says so.
- [ ] Your agent shows "Showed you an approval" and "Your decision on the card".

## Allowing an agent again

- [ ] An agent connected before it could ask for leave (connected with `broccoli:read` only) is refused on its first leave request and opens Allow, titled "Allow Claude Code to also change things for you?" with "Claude Code is connected and can read." and no "This replaces" note.
- [ ] After "Allow" the request goes through, and Your agent shows "Can read, ask for leave and change anything you can"; "Cancel" leaves it reading, with "Can read".

## One agent per person

- [ ] With Claude Code connected, `codex mcp add broccoli --url $URL/api/mcp` and `codex mcp login broccoli` show "This replaces Claude Code, connected …" on the Allow page.
- [ ] After "Allow", Codex answers, and Claude Code's next call is refused and asks to sign in again.
- [ ] The second person connecting their agent does not end the first person's connection.

## Endings

- [ ] Resetting the person's password by email ends the connection: the agent's next call is refused.
- [ ] Signing out in the browser does not end the connection: the agent keeps answering.

## Private plugins on managed and self-hosted HTTPS workspaces

- [ ] Use a fresh ChatGPT account that can install private plugins and a fresh Broccoli employee with no authorised agent. Use separate browser profiles. Repeat with Claude and another employee. Stop if Allow warns that another agent will be replaced.
- [ ] On Your agent and Studio, check the note that the official plugin is coming soon, then download each private ZIP. Check that the only server is this workspace’s HTTPS address with `/api/mcp`. No personal credentials, query or fragment are included. Downloading leaves access unchanged.
- [ ] As an admin, open Share with your team or Settings › Workspace › Team plugins. Upload the same ZIP in the chosen client and share it with the employee. Save its plugin page link. Reload. A link to another host or a sign-in URL is refused and the saved value survives.
- [ ] The employee sees Open Broccoli for that client and no link editor. The other tab stays independent. Clearing the link restores the download and leaves authorised agents alone.
- [ ] From the shared link or a personal ZIP upload, install and enable Broccoli, sign in and confirm the expected company, person and access. No client ID, redirect URI or token entry. Close and reopen setup before the first call. The same grant still offers the account check.
- [ ] In a new chat select Broccoli and ask “Who am I in Broccoli?” Pass only if the first tool call is an authenticated, read-only `who_am_i` returning the employee’s expected email and Your agent shows a successful call for this connection. A grant or tool list alone is insufficient.
- [ ] With a fresh owner in an isolated demo, check that ChatGPT setup explains the separate permission for changes. After the read-only check, request a Studio preview. Verify Broccoli requests additional access before a write. Decline and check that no build starts. Record a client that fails to show the request.
- [ ] In a separate run disable the connector before the check. The account stays unverified. Enable it and retry in a new chat on the same connection. No second registration, credential prompt in chat or uninstallation.

## Your agent page

- [ ] "Your agent" is in the menu for every signed-in person, and manual setup shows the address the browser is on plus `/api/mcp`, with Copy.
- [ ] On a self-hosted instance, setup and Team plugins remind you to use the public HTTPS address before downloading, with a link to set `SELF_HOSTED_PUBLIC_URL`.
- [ ] The Claude and "Claude Code or Codex" tabs show their steps. Each command’s Copy copies it with this address.
- [ ] On Your agent and Studio, manual setup is under the plugin steps on both managed and self-hosted HTTPS. ChatGPT has five steps from adding a custom server with OAuth to trying @Broccoli. On HTTP both clients show the public HTTPS requirement without plugin actions or a waiting line. The CLI tab still offers commands, address and waiting line.
- [ ] On HTTPS, “Copy address and open ChatGPT” copies this site's full `/api/mcp` address and opens `https://chatgpt.com/plugins` in a new tab. Block pop-ups and press Enter on the button. Focus stays on the button. “Address copied.” clears after two seconds, “Open ChatGPT Plugins” still works and Enter copies the address again.
- [ ] Block clipboard access. The button keeps you in Broccoli and explains how to copy by hand. Copy selects the full address and “Open ChatGPT Plugins” opens the same page. At phone width the whole address stays visible before and after Copy, and all controls fit.
- [ ] For a client named ChatGPT, the test prompt repeats the @ step after Allow.
- [ ] Choose Allow for Claude Code. Within a second, Your agent (left open, not focused) shows "Access granted", the time allowed and "No recent successful calls". The menu item gains a dot labelled "Access granted". Listing tools, a refused call and a successful token call all leave that status unchanged.
- [ ] After the first successful tool call by Claude Code, the card shows "Last successful call" with its date and time, and the test prompt disappears without a reload. Disconnect and allow the same client again. Its earlier calls stay in Recent activity and the new card starts with "No recent successful calls".
- [ ] Reopen Your agent a day after Allow without a successful call. The test prompt is still there. A connection older than the 30-day activity window does not get the prompt again when its last call expires.
- [ ] Dismiss the test prompt. Replace the client without closing the page. The new client gets its own test prompt and a closed Disconnect dialog.
- [ ] Hold the first activity response in the browser, make a successful tool call, then release the older response. The page shows the call and its time without a reload. When the call leaves the 30-day window, the card and the list both drop it.
- [ ] With Your agent open in two tabs, Disconnect in one turns the other to "You disconnected Claude Code." within a second.
- [ ] With Your agent open, a password reset in another browser turns it to "Claude Code was disconnected when your password was reset." within a second.
- [ ] After the network drops and comes back (DevTools offline, then online), a Disconnect made meanwhile shows without a reload.
- [ ] After allowing access and until a successful call, the card opens with "Test Claude Code with Broccoli"; × hides it. On a fresh instance with no calls yet, "Recent activity" shows a dashed box with "Give Claude Code the paperwork." and one Try “What do I need to do in Broccoli today?” chip whose Copy copies the prompt; pasting it into a new session of the agent gets an answer (Codex loads Broccoli's tools only in a session started after login). There is no "Last 30 days" beside the heading in this empty state. Check this before making the first agent call.
- [ ] With Your agent open and not focused, asking the agent "Who is my manager in Broccoli?" adds "Looked you up" at the top of the list within a second with a quiet eye tile and no status word, tinted with a soft brand tint that fades once over about 1.2 s with no slide or pulse; a search adds "Searched people · N found", never the name searched for. A change call such as requesting leave adds its row with a green pencil tile and "Changed". The new row's time reads "Just now" and later its clock time, such as "17:21". The list itself is not a live region; a hidden polite status line says "1 new call" (or "N new calls" for a batch).
- [ ] A refused call (such as `find_people` with an invalid `after`) is its own row showing its plain action and "Not allowed" in ink, not grey or red and not a badge; a failed call shows "Didn’t work". Open the refused row's "Details" button: the panel shows only the exact time to the second, the tool name in monospace and the result word "Not allowed"; the failed row's panel shows "Didn’t work", and a successful call's panel shows "Done". No arguments, results or error text appear.
- [ ] "Recent activity" and "Last 30 days" head the section; answered calls whose tool only reads show a quiet light-grey eye tile and no visible status word (a hidden label reads "Read" to screen readers), while answered calls that change things show a green pencil tile and "Changed" in green; refused and failed calls show their own tiles and "Not allowed" and "Didn’t work" in ink. Read or change comes from the tool's `readOnlyHint` when recorded; no hint counts as a change, so a false flag does not prove the tool wrote anything, and answered rows recorded before this flag read false and show "Changed" (pre-existing refused and failed rows keep their problem words). Rows lead with the plain action, then any status word, a clock time on the right and a Details caret button or a count button such as "2 calls". When every call comes from the connected agent, rows don't repeat its name; on a tokens-only page or when the only calls came from a token or another agent than the connected card, rows name the caller.
- [ ] Reloading or opening Your agent immediately shows the newest calls from the last 30 days from the existing activity queries; there is no live/earlier split and no "Show history" toggle.
- [ ] Consecutive answered calls with the same caller, tool, result count and read/change kind group into one row with the plain action title and a "2 calls" or "3 calls" button (inputs need not match). A different row, caller, tool, result count, read/change kind, refused or failed call breaks the group; refused and failed calls always stay single rows. Open "2 calls": the panel lists each call newest first with time to the second, tool name and result word "Done" (only answered calls group; refused and failed calls stay single rows and show "Not allowed" and "Didn’t work" in their own panels).
- [ ] Details and call buttons are real buttons with `aria-expanded`; Enter and Space toggle them, the visible focus ring shows, the accessible label flips to "Hide details" on a single call or "3 calls — Hide calls" on a group (the visible "3 calls" stays), and focus stays on the button after hiding. Multiple rows' panels can be open at once.
- [ ] To see loading on an uncached visit, in DevTools block only the `YourAgentActivity` GraphQL request (never pause all API requests) and reload: the box shows three still placeholder rows with no shimmer, `aria-busy="true"`, and screen readers read "Loading recent activity".
- [ ] With only `YourAgentActivity` failing once in DevTools, the section shows one `role="alert"` row with "Couldn’t load activity." and a "Try again" button; restore the request, click Try again and the list appears. Fail only that request once more and make an agent call: the next live nudge also retries the read. Your agent and other page content still work.
- [ ] More calls than fit scroll inside the box, which stops at `min(432px, 55vh)` and shows a thin scrollbar; the page itself does not grow.
- [ ] With more than 50 retained calls in the last 30 days, made with varied tools or outcomes so rows don't collapse, "Show older" at the end of the box loads up to 30 calls into the same list, newest first and without duplicates; live calls arriving meanwhile keep the loaded older pages and show at the top. When the last page loads and the button disappears, focus moves to the end copy, which reads "That’s all from the last 30 days." A refresh that replaces the whole newest page resets the older pages so Show older reloads from the new cursor. A short list of three calls shows neither the button nor the end copy.
- [ ] While scrolled down, a new call appears without jumping the visible rows (including a visible line inside an open group) and a floating dark "1 new" (or "N new") button sits at the top of the box. Clicking it scrolls to the top, moves focus to the first row's details button and hides the button; scrolling up also hides it. A new answered call from the same caller with the same tool, result count and read/change kind joins the top group, updates its call count and time, and tints once; a second batch less than 1.2 s later restarts the tint.
- [ ] Long action titles and caller names truncate with an ellipsis and expose their full text in a `title` tooltip; the status word never truncates. On phone width, titles wrap to at most two lines, the caller wraps in full and the time moves into the meta line.
- [ ] Under reduced motion (DevTools rendering, `prefers-reduced-motion: reduce`), new rows appear without a tint, slide, pulse or stamp animation.
- [ ] "Disconnect", then "Disconnect" in the confirm, shows "You disconnected Claude Code."; the agent's next call is refused.
- [ ] After a password reset by email and signing in again, the page says the agent was disconnected when the password was reset.
- [ ] At 390 px, "Recent activity" fits without sideways scroll, titles wrap to at most two lines, the time sits in the meta line, caller and status segments wrap without a dangling dot, Details and call buttons are at least 44 px tall, the Try chip is 44 px tall, and an open group's details panel wraps its time, tool name and result word.
- [ ] At phone width the tabs scroll sideways, and the address and Copy stay on one line.

## Managed sign-in

On a managed workspace created through the website (with the QA mock providers):

- [ ] Signed out, connecting an agent as the owner leads to "Sign in with email"; signing in returns to the Allow page, not My tasks.
