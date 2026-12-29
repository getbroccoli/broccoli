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

## Saved list views

Use a page with view tabs. For example, on a synthetic Issues page at `/issues`, rename a built-in view to **Active** and save two exclusions, Done and Cancelled under Status and one person under Assignee. Include an unassigned open issue and one assigned to someone else.

1. Call `find_operations` with `{"query":"saved list views"}`. For the full signatures use `{"query":"pageListViews, recordsInView"}`.
2. Call `run_read` with `{"operation":"pageListViews","values":{"path":"/issues"}}`. Check the visible names include Active and omit the old name.
3. Call `run_read` with `{"operation":"recordsInView","values":{"path":"/issues","name":"Active"},"fields":"totalCount edges { node { id title } } pageInfo { hasNextPage endCursor }"}`. Compare the rows with the saved tab after clearing any unsaved changes. Both open issues should remain.
4. For a count alone, use `"fields":"totalCount"`. A list without a count returns null. To continue a list, pass the previous `endCursor` as `after` in `values`.
5. Save a personal view on Inventory. Repeat with `/inventory` and its visible name. Use the actual path for pages that include a record in the address.

- [ ] A hidden, missing or different person's view cannot be opened. Two visible names that match after trimming spaces and ignoring case give an ambiguity error.
- [ ] The rows and count include only records the signed-in person may read.

## Leave and tasks

As the Employee, with time off turned on, a manager set and Annual leave left:

- [ ] "How much annual leave do I have left?" answers with the same remaining and waiting days as the person's panel.
- [ ] "Ask for next Monday to Wednesday off, half day on Wednesday" first shows the days, the total (2.5 days) and the balance after, and asks to confirm; nothing is saved before the confirmation.
- [ ] After confirming, the agent says it is waiting for approval; the person's panel shows the days waiting, and the manager's My tasks has "…'s Annual leave, …".
- [ ] Asking for the same days again is refused as a clash; no second request appears.
- [ ] Sickness (No approval) is booked straight away: on the calendar at once, and the manager gets no task.
- [ ] "What do I need to do?" lists the person's tasks with links that open them in Broccoli.
- [ ] Your agent shows "Checked your leave", "Worked out a leave request" and "Listed your tasks · N found" as reads with a quiet eye tile and no status word, and "Asked for leave" as a change with a green pencil tile and "Changed"; never dates or names.

## Setting up leave

As the owner, with an agent connected to read and write and one employee who has annual leave.

- [ ] "Give Ana 5.5 days for next year" makes the agent ask whether that is all Ana has left or extra days, and changes nothing yet.
- [ ] "Ana has 5.5 days left in total on 1 January" shows the balance before and after, and asks before saving. After "Yes", Ana's card on Time off shows the same balance as the agent.
- [ ] "Move Ana to 25 days plus public holidays from 1 January" shows Ana's balances before and after without changing them; after "No", nothing changed on Ana's card.
- [ ] With Time off off in Settings › Manage modules, "Can people book holiday?" is answered with Time off being switched off. After "Turn it on", Broccoli restarts and the agent goes on when asked again.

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

## Connecting Claude and ChatGPT over HTTPS

On an instance with a public HTTPS address, with separate fresh employees who have no connected agent:

- [ ] The Claude tab shows three steps. "Copy and open Claude" copies this site's address with `/api/mcp` and opens `https://claude.ai/customize/connectors` in a new tab. After Add → Add custom connector and Connect, Broccoli asks to sign in and to allow Claude.
- [ ] The ChatGPT tab shows three steps. "Copy and open ChatGPT" copies the same address and opens `https://chatgpt.com/plugins`. After + → Add custom MCP server with OAuth and "Create as a plugin", Broccoli asks to sign in and to allow ChatGPT. No client ID, redirect URI or token is typed anywhere.
- [ ] "Can’t see Add custom MCP server?" explains that the ChatGPT workspace has to allow custom MCP servers.
- [ ] In a new chat the question under "Try it in a new chat" answers with the employee's own email, and the section leaves Your agent without a reload.
- [ ] With a fresh owner, ask for a Studio preview after the read-only check. Broccoli asks for the extra access before anything is built; declining starts no build.

## Team plugins

As an admin over HTTPS, Settings › Workspace › General. Over HTTP the section is absent.

- [ ] ChatGPT reads "Not shared" with three steps: create the plugin, share it with the team, paste its link. A link to another host or a sign-in URL is refused and the saved one stays.
- [ ] After Save, ChatGPT reads "Shared" with **Change**, and the steps are gone, also after a reload. The employee's ChatGPT tab shows "Acme Corp has Broccoli ready in ChatGPT" with "Open Broccoli in ChatGPT"; their Claude tab still shows its steps.
- [ ] "Set up without the plugin" shows the employee the three ChatGPT steps instead, and "Use the team plugin" brings the plugin back. With the keyboard, focus stays on that button.
- [ ] **Change**, an empty link and "Remove link" bring back "Not shared"; after each save by keyboard, Tab continues inside the ChatGPT card; agents already connected keep answering.
- [ ] Claude shows how an owner adds Broccoli to the Claude organisation and how each person then connects. A Claude link saved earlier shows as "Shared" and can be changed or removed.
- [ ] After an admin allows ChatGPT and before a plugin is shared, Your agent also shows "Save your team the setup", whose button opens Workspace settings. An employee never sees it.

## Your agent page

- [ ] "Your agent" is in the menu for every signed-in person. The page has one card with the Claude, ChatGPT and "Claude Code or Codex" tabs (the last reads "Terminal" on a phone), no tokens and no activity list while nothing is connected.
- [ ] "Claude Code or Codex" shows both commands with this address, each with Copy, and works over HTTP too. "Use another agent" adds the bare address.
- [ ] Over HTTP the Claude and ChatGPT tabs show "Claude needs a secure address" and "ChatGPT needs a secure address" with "How to set the address" instead of steps and a waiting line.
- [ ] Block pop-ups and press Enter on "Copy and open ChatGPT". The focus stays on the button, and a line below offers "open ChatGPT" as a plain link.
- [ ] Block clipboard access. "Copy and open ChatGPT" keeps you in Broccoli, selects the whole address and says to copy it by hand, with a link that opens the same page.
- [ ] Choose Allow for Claude Code. Within a second, Your agent (left open, not focused) shows "Access granted" and "Acts as you, … · Can read", and "Try it in a new chat" with a question to copy. The menu item gains a dot labelled "Access granted". Listing tools, a refused call and a successful token call all leave that status unchanged.
- [ ] After the first successful tool call by Claude Code, the card adds "Last used just now", later "Last used today, 17:21", and "Try it in a new chat" disappears without a reload. Disconnect and allow the same client again. Its earlier calls stay in Recent activity and the question is back. A connection older than the 30-day activity window does not get the question again when its last call expires.
- [ ] Reopen Your agent a day after Allow without a successful call. "Try it in a new chat" is still there.
- [ ] Replace the client without closing the page. The new client gets its own question to try and a closed Disconnect dialog.
- [ ] Hold the first activity response in the browser, make a successful tool call, then release the older response. The page shows the call and its time without a reload. When the call leaves the 30-day window, the card and the list both drop it.
- [ ] With Your agent open in two tabs, Disconnect in one turns the other to "You disconnected Claude Code." within a second.
- [ ] With Your agent open, a password reset in another browser turns it to "Claude Code was disconnected when your password was reset. Connect it again below." within a second.
- [ ] After the network drops and comes back (DevTools offline, then online), a Disconnect made meanwhile shows without a reload.
- [ ] On a fresh instance with no calls yet, the connected page has no "Recent activity" section. Check this before making the first agent call.
- [ ] With Your agent open and not focused, asking the agent "Who is my manager in Broccoli?" adds "Looked you up" at the top of the list within a second with a quiet eye tile and no status word, tinted with a soft brand tint that fades once over about 1.2 s with no slide or pulse; a search adds "Searched people · N found", never the name searched for. A change call such as requesting leave adds its row with a green pencil tile and "Changed". The new row's time reads "Just now" and later its clock time, such as "17:21". The list itself is not a live region; a hidden polite status line says "1 new call" (or "N new calls" for a batch).
- [ ] A refused call (such as a write the person may not make) is its own row showing its plain action and "Not allowed" in ink, not grey or red and not a badge. A call with a mistake (such as `find_people` with an invalid `after`, or `run_read` with a field that does not exist) shows "Invalid request" with its own tile, and the corrected call after it is a separate row. A failed call shows "Didn’t work". `find_operations` reads "Searched available actions". Open the refused row's "Details" button: the panel shows only the exact time to the second, the tool name in monospace and the result word "Not allowed"; a mistake's panel shows "Invalid request", the failed row's panel shows "Didn’t work", and a successful call's panel shows "Done". No arguments, results or error text appear.
- [ ] "Recent activity" and "Last 30 days" head the section; answered calls whose tool only reads show a quiet light-grey eye tile and no visible status word (a hidden label reads "Read" to screen readers), while answered calls that change things show a green pencil tile and "Changed" in green; refused calls, calls with a mistake and failed calls show their own tiles and "Not allowed", "Invalid request" and "Didn’t work" in ink. Read or change comes from the tool's `readOnlyHint` when recorded; no hint counts as a change, so a false flag does not prove the tool wrote anything, and answered rows recorded before this flag read false and show "Changed" (pre-existing refused and failed rows keep their problem words). Rows lead with the plain action, then any status word, a clock time on the right and a Details caret button or a count button such as "2 calls". Every row names the agent that called, also when it is the connected one. Calls made with a personal token are listed in Settings › Personal tokens instead.
- [ ] Reloading or opening Your agent immediately shows the newest calls from the last 30 days from the existing activity queries; there is no live/earlier split and no "Show history" toggle.
- [ ] Consecutive answered calls with the same caller, tool, result count and read/change kind group into one row with the plain action title and a "2 calls" or "3 calls" button (inputs need not match). A different row, caller, tool, result count, read/change kind, or unanswered call breaks the group; unanswered calls always stay single rows. Open "2 calls": the panel lists each call newest first with time to the second, tool name and result word "Done" (only answered calls group; the others show "Not allowed", "Invalid request" or "Didn’t work" in their own panels).
- [ ] Details and call buttons are real buttons with `aria-expanded`; Enter and Space toggle them, the visible focus ring shows, the accessible label flips to "Hide details" on a single call or "3 calls — Hide calls" on a group (the visible "3 calls" stays), and focus stays on the button after hiding. Multiple rows' panels can be open at once.
- [ ] While the first activity read is running, the section stays away instead of flashing an empty box.
- [ ] With only `YourAgentActivity` failing once in DevTools, the section shows one `role="alert"` row with "Couldn’t load activity." and a "Try again" button; restore the request, click Try again and the list appears. Fail only that request once more and make an agent call: the next live nudge also retries the read. Your agent and other page content still work.
- [ ] More calls than fit scroll inside the box, which stops at `min(432px, 55vh)` and shows a thin scrollbar; the page itself does not grow.
- [ ] With more than 50 retained calls in the last 30 days, made with varied tools or outcomes so rows don't collapse, "Show older" at the end of the box loads up to 30 calls into the same list, newest first and without duplicates; live calls arriving meanwhile keep the loaded older pages and show at the top. When the last page loads and the button disappears, focus moves to the end copy, which reads "That’s all from the last 30 days." A refresh that replaces the whole newest page resets the older pages so Show older reloads from the new cursor. A short list of three calls shows neither the button nor the end copy.
- [ ] While scrolled down, a new call appears without jumping the visible rows (including a visible line inside an open group) and a floating dark "1 new" (or "N new") button sits at the top of the box. Clicking it scrolls to the top, moves focus to the first row's details button and hides the button; scrolling up also hides it. A new answered call from the same caller with the same tool, result count and read/change kind joins the top group, updates its call count and time, and tints once; a second batch less than 1.2 s later restarts the tint.
- [ ] Long action titles and caller names truncate with an ellipsis and expose their full text in a `title` tooltip; the status word never truncates. On phone width, titles wrap to at most two lines, the caller wraps in full and the time moves into the meta line.
- [ ] Under reduced motion (DevTools rendering, `prefers-reduced-motion: reduce`), new rows appear without a tint, slide, pulse or stamp animation.
- [ ] "Disconnect", then "Disconnect" in the confirm, shows "You disconnected Claude Code." with that agent’s tab open; the agent's next call is refused.
- [ ] After a password reset by email and signing in again, the page says the agent was disconnected when the password was reset.
- [ ] At 390 px, "Recent activity" fits without sideways scroll, titles wrap to at most two lines, the time sits in the meta line, caller and status segments wrap without a dangling dot, Details and call buttons are at least 44 px tall, and an open group's details panel wraps its time, tool name and result word.
- [ ] At phone width the three tabs fit without scrolling, the whole address stays visible, and its button is full width below it.

## Managed sign-in

On a managed workspace created through the website (with the QA mock providers):

- [ ] Signed out, connecting an agent as the owner leads to "Sign in with email"; signing in returns to the Allow page, not My tasks.
