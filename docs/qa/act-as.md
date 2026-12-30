# QA: Act as another employee

A manual check of acting as someone from their panel, the banner, and stopping, against a development stack.

## Setup

1. Start the stack as in [QA setup](setup.md) and choose "Explore the demo", which signs you in as the demo's owner.
2. For the manager checks, use an instance with an owner account: add a manager and their direct report as in [QA setup](setup.md), invite the manager as [Invites](invites.md) shows, and sign in as them in a second browser.

## Start

- [ ] In People, a person's ⋯ menu shows "Act as <name>" first. Your own panel never shows it.
- [ ] "Act as" opens Today greeting that person, with a dark bar across the top: "Acting as <name>" and "Stop acting as". The bar stays put while the page scrolls, and stays on one line on a phone, shortening a long name.
- [ ] Open a person's panel while acting, on desktop and phone: it starts below the bar, which stays readable. The first click on the bar closes the panel, and "Stop acting as" then works.
- [ ] In a preview, the bar is above the yellow preview banner, and a panel still starts below the bar.
- [ ] On a phone, signed in as an admin, act as another admin and open a category in Settings › Inventory: Cancel and Save stay in sight.
- [ ] Tasks, Time off and the profile menu are that person's. Requesting time off as them shows "N days requested."

## While acting

- [ ] The ⋯ menu of other people shows no "Act as", no invite actions and no Remove; the panel offers no Permissions change.
- [ ] Your agent says to stop acting first, with no connection steps; Settings has no Personal tokens; an agent's Allow page opens Today instead.
- [ ] The profile menu shows the person's name without your sign-in email.
- [ ] Signed in as a user who sees "Password" before acting, the profile menu offers no "Password" while acting, and offers it again after stopping.
- [ ] In the demo, the green banner still counts down the demo's days, and the profile menu offers no Sign out.
- [ ] Before acting, with an unsaved edit in someone's panel, "Act as" in its ⋯ menu first asks to discard it. "Keep editing" leaves you yourself, also after you open Today later; "Discard" starts acting.
- [ ] With a second tab open, starting or stopping in one reloads the other. If that tab keeps an unsaved edit, it can neither read nor save anything until reloaded.

## Someone invited who hasn't joined

On the instance with an owner account and the Expenses module on. As the employee, submit two claims, have a third approved, and leave one expense out of any claim. Invite Dana with "Finance" and don't accept.

- [ ] As the owner, act as Dana: Expenses shows "Everyone’s claims" and "Everyone’s expenses". "All" lists the three claims and "To pay" only the approved one. The unclaimed expense is in no list, and its address says it can't be found.
- [ ] While acting as Dana, change her last name on her own panel, then stop: her History names you as the author.
- [ ] As an admin without Finance, Dana's ⋯ menu has no "Act as", and in Settings › Permissions › Test permissions "Act as Dana" is disabled with "They hold a profile you don’t."
- [ ] Keep acting as Dana and expire her invite as [Invites](invites.md) shows, then reload: the bar still names her, and Expenses shows only "My expenses" and "My claims". The admin without Finance can now act as her, and her invite link says "This invite link no longer works".
- [ ] Resend her invite with Finance, act as her, cancel the invite in a second browser and reload: only the two "My" tabs are left.
- [ ] Invite her again with Finance, act as her, and accept the invite in a second browser: after a reload "Everyone’s claims" is still there.

## Stop

- [ ] "Stop acting as" opens your own Today, the bar is gone, and Tasks shows the approval of the request made as them, named after them.
- [ ] Their panel lists the request as theirs, waiting for approval.

## Who may

- [ ] A manager's ⋯ menu offers "Act as" for a direct report, never for someone further down, a colleague, their own manager, or a report who is an admin.
- [ ] An admin's menu offers it for everyone but themselves, the owner's person and anyone holding a profile the admin doesn't.
- [ ] The owner's menu offers it for everyone but themselves, an admin and the holder of a custom profile included. Acting as the admin, Settings shows the admin's pages except Permissions and Documents, and no Reset.
