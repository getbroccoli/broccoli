# QA: Expenses

A manual check of recording, claiming, approving and paying expenses against a development stack.

## Setup

1. Start the stack and explore the demo company as in [QA setup](setup.md); you are the demo's owner.
2. Invite three people with `example.com` addresses and accept each from Mailpit: an employee, their manager, and one who holds the "Finance" profile.
3. Have a PNG or PDF receipt and a text file at hand. Receipts are read only with Broccoli AI and "Read receipts with AI" on, in Settings › Workspace › AI or Settings › Expenses; otherwise the forms ask for the details.

## Record

- [ ] With nothing recorded, `/expenses` invites a first expense and the three totals read £0.00.
- [ ] "New expense" offers a receipt, mileage and per diem; without receipt reading, nothing promises that a receipt fills in the form.
- [ ] A text file as the receipt is refused with its name and "not a PDF, JPG, PNG or HEIC file."
- [ ] An empty file and one over 10 MB are refused at once, each saying why; nothing is uploaded.
- [ ] Saving with no category or total points at the first one missing and saves nothing.
- [ ] Offline, Save keeps the dialog and everything typed, and says "No answer from Broccoli. Check your connection and try again."; closing it stays open and offers Discard. Online again, Save works.
- [ ] In New expense with a receipt, change the merchant, choose "Split into lines" and leave an Amount empty. × and Escape ask "Discard your changes?": "Keep editing" keeps everything typed, "Discard" closes and the receipt's draft stays as it was. The footer's Discard closes at once and deletes the draft. Save and Claim now still point at the empty field and save nothing.
- [ ] "Paid in another currency" asks "How many pounds for 1 EUR" and works out the pounds.
- [ ] In "In pounds", delete and type digits: the field keeps what you type, and the line below says "your rate" beside the ECB rate. With what the card charged and several lines, the claim pays exactly that amount.
- [ ] Turn a category off in settings, then save a draft that has it: it says the category can no longer be used and to choose another.
- [ ] With a Meals limit of £25.00 a person that pays up to the limit, picking Meals asks "How many people?", starting at 1. A £120.00 lunch for 4 saves with "You get £100.00 of £120.00"; the approver reads "People" 4. Another category doesn't ask.
- [ ] Switching on "Return journey" for mileage renames the field "Distance, there and back".
- [ ] A journey is named by its miles and where it went, such as "Mileage · 38 miles to York", or "… to York and back" for a return journey.
- [ ] The expense page shows the receipt beside the form, and the size of a small file in KB.
- [ ] A PDF receipt shows its page in New expense, on the expense page and in the manager's task, at 390 px too. A HEIC photo says it can't be shown and offers Download.
- [ ] Without receipt reading, a receipt with no details says "Broccoli isn’t set up to read receipts here."; the owner gets the link "Check receipt reading in Settings", an employee is told to ask an admin. Typing the details and saving works.
- [ ] In a workspace set up with an OpenRouter key or its own agent, Settings › AI opens with "Receipt reading is not available here." and why; the switch reads "Not available" and is disabled.
- [ ] With receipt reading on, an unreadable receipt, such as a blank page, first reads "Reading your receipt…", then "Broccoli couldn’t read this receipt." with "Read again". What you typed stays, and the expense can be claimed.
- [ ] Upload an itemised receipt with delivery and an order number. Check its description, editable lines, categories, total and VAT at desktop and phone widths. Change a category, save and reopen. The total and VAT stay the same.
- [ ] Remove a scanned receipt. Untouched items and the order number clear. Repeat after saving an edited line and description. Both edits stay.
- [ ] A receipt whose items miss the printed total by a penny opens with one line for the total.
- [ ] Upload an itemised EUR receipt four times: its date today or earlier, or after today, each with an ECB rate stored and without one. For "without", keep `exchange_rates` free of EUR and pound rows but not empty. Every draft opens with the merchant, the printed date, all items and their euro amounts, at 390 px too.
- [ ] With a rate, the pounds are filled in. Without one, "In pounds" is empty, the form says "No European Central Bank rate for this date. Type the rate, or the amount your card charged.", the list shows no amount, and Claim and Claim now are off. The dialog's footer gives the reason and says the draft can be saved without a rate.
- [ ] With the date after today, "This date is after today, so the expense can’t be claimed. Check it against the receipt." shows under Date and in the dialog's footer. Changing only a category saves. Claiming is refused for the date until it is corrected; another date after today can't be picked.
- [ ] While it waits for a rate, change an amount, a description and a category, save and reopen: the euro amounts and texts are kept, and the untouched "From receipt" notes stay.
- [ ] On a waiting draft, type a rate, clear it and save: it is refused. "Continue without a rate" brings the euro amounts back and keeps the other edits, and Save works. The same for a card charge.
- [ ] Change the date or currency of a priced draft: pounds from the old day never stay as if they were current, and clearing the date (click the chosen day again) empties them. Going back restores them. While the rate is still loading, Claim now is off but no error shows.
- [ ] Type a rate so low that an item comes to £0.00: a note beside the rate and the dialog's footer say to use one total or enter what the card charged. Save is refused and the lines stay as they were.
- [ ] Store a rate for that date and reopen the draft: the form shows the pounds and offers Save with nothing else changed. After Save it can be claimed. On two more waiting drafts, a typed rate and "what my card charged" work too, and the claim pays exactly the card amount.
- [ ] A receipt read without a date opens with "Pick a date", not today. Save says "An expense needs a date." and saves nothing. In New expense, × closes at once while nothing was changed and the draft stays as it was; after a change it asks "Discard your changes?", and "Keep editing" keeps the change.
- [ ] With no rate stored, open Expenses and run this in the devtools console. It holds the dialog's own answer for 15 seconds, so the list behind the dialog is first to hear that the receipt is read:

  ```js
  const send = window.fetch;
  window.fetch = async (url, options) => {
    const response = await send(url, options);
    if (!String(options?.body).includes('"operationName":"Expense"')) return response;
    const { data } = await response.clone().json();
    if (data.expense?.readingReceipt === false)
      await new Promise((done) => setTimeout(done, 15_000));
    return response;
  };
  ```

  Then New expense › Receipt, and upload a five-item EUR receipt. The dialog fills in all five lines with their euro amounts before the held answer arrives, and each can be edited. Save without changing anything, reload and reopen the draft: the same five lines.

- [ ] Change the merchant, then follow a menu link: "Discard your changes?" keeps you on the page with "Keep editing" and leaves with "Discard".
- [ ] Type a journey in New expense › Mileage, then press the browser's Back: the same question; "Keep editing" keeps what was typed.
- [ ] Save a change offline and leave at once: a message says the expense couldn’t be saved.

## Mileage distance

Needs a Google Maps key saved as in [Google Maps settings](google-maps-settings.md).

- [ ] In New expense › Mileage, a line under the addresses says they are sent to Google Maps, with links to Google's terms and privacy policy. Without a key the line is absent.
- [ ] Fill in From and To, then leave the field: "Working out the miles…", then "Google Maps says 42.3 miles." under Distance. The Distance field stays as you left it.
- [ ] "Return journey" doubles the number and adds "there and back" at once. Changing an address removes the number until you leave the field.
- [ ] Type in To, then click "Return journey" straight from the field: the switch turns on with that first click.
- [ ] An address Google can't find says which one and "Type the miles." With Google unreachable it says "Google Maps didn’t answer. Type the miles." Both times the expense saves and can be claimed.
- [ ] A bicycle journey looks nothing up.
- [ ] Opening a saved journey looks nothing up until an address changes.
- [ ] "Check on Google Maps" shows once both addresses are filled, with or without a key, and opens the route in a new tab.
- [ ] Claim 120 miles for the return journey: the manager's task reads "Google Maps says 84.6 miles, claimed 120." with "Check on Google Maps". Less than a mile apart, or without a key, only the link shows.

## Claim and approve

- [ ] In the list, an expense that needs details has no checkbox and its name lines up with the others.
- [ ] Claim two car journeys that together pass 10,000 miles in the tax year: the dialog's total is what the claim then shows, with a line saying the later one pays less.
- [ ] Change the company currency with a pound draft open: the draft and its claim stay in pounds. Selected with a euro one, the bar reads "€8.00 + £12.40" and the claim says to claim each currency on its own.
- [ ] Select two and Claim: the totals move from "To claim" to "On its way". With a receipt missing, the dialog names the expense that needs one and Claim stays off. More than five problems are cut to five and "The claim has more problems."
- [ ] The manager's task lists each expense by the name its employee sees, such as "Mileage · 38 miles to York · £20.90", with its receipt; mileage shows "Check on Google Maps" and per diem reads "Mileage and per diem need no receipt."
- [ ] Approve one, reject one with a reason and submit. The employee sees the reason in the list and on the expense, which offers Delete and Claim, and the old claim says it is "Not claimed again" until it is.
- [ ] A submitted, approved or paid expense offers no Delete on its receipt and says why; "Add file" still works and says only "File added". After the claim is withdrawn, Delete is back.
- [ ] Withdraw a submitted claim: its expenses go back to not claimed.
- [ ] With more than 200 rows, My expenses keeps "Next page" and "First page" for page-specific selection. My claims appends the remaining claims on scroll. Totals count every row.
- [ ] Two expenses with the same receipt file say "Same receipt as" and name the other one.
- [ ] When the employee's manager changes while a claim waits, the claim leaves the old manager's tasks, and the new manager gets the task and its email. An approved claim keeps its approver.
- [ ] Two people claim the same receipt file: Finance sees "Same receipt as" with the other person's name on both claims, on each expense and under "To pay", and it opens the other claim. Neither claimant sees anything; the claims can still be approved and paid.
- [ ] The manager and Finance see whose claim or expense they opened; another employee's address says it can't be found and links back to Expenses.

## Pay

- [ ] Expenses is one menu entry. Its tabs are "My expenses" and "My claims"; Finance, an Admin and the Owner also see "Everyone’s claims", open on "To pay" with its count, and "Everyone’s expenses". The totals show on the two "My" tabs only.
- [ ] A filter on "Everyone’s claims" survives a visit to "Everyone’s expenses" and back; the "My" tabs drop it.
- [ ] On a phone the tabs stay on one line, the row scrolls, and an address with `?tab=everyones-expenses` opens with that tab in sight. It stays in sight when the phone turns, and End on the keyboard shows the last tab whole.
- [ ] On a phone, scroll down Everyone’s expenses, open one and go back: the list is where you left it, not back up at the tabs.
- [ ] As the employee, `/expenses?tab=everyones-claims` shows My expenses on "Not claimed" even with a `view` or `after` in the address, and `/management/expenses` says the page can't be found.
- [ ] As Finance, the old address `/management/expenses?view=paid` opens "Everyone’s claims" on "Paid", `/management/expenses?tab=expenses` opens "Everyone’s expenses", and Back doesn't return to the old address.
- [ ] "Mark paid" by bank transfer is refused for someone without bank details and says what to do; Payroll with a reference goes through.
- [ ] With the bank details grant removed from the Finance profile, "Paid to" says "You can’t see this" and "Mark paid" by bank transfer says they can't see the person's bank details; Payroll goes through.
- [ ] The person's own claim under "To pay" says they have no bank details and links to their profile; once added, the notice is gone. Nobody else sees it.
- [ ] The paid claim shows "Paid" for its total, the date, method and reference; the employee's "Paid" total grows.
- [ ] Both CSV files under "Export" hold the reference. Offline, the export says there was no answer. A merchant or claim name that starts with "=" shows as text in a spreadsheet.
- [ ] Every expense, claim and payment day shows its year, such as "16 Dec 2026".
- [ ] With more than 50 claims picked, "Mark paid" says beside its buttons that 50 is the most at a time, on a phone too.
- [ ] The "paid" email ends "by bank transfer" or "through payroll"; for another method it gives only the day.
- [ ] Removing someone from People says how many of their claims aren't paid yet; with none, it says nothing.
- [ ] With two people who may pay, "Mark paid" on your own claim is off and names who can pay it; picked with others, the payment is refused and names your claim. With nobody else who may pay, you can pay it.
- [ ] Undo paid puts the claim back under "To pay".
- [ ] With more than 200 rows, To pay keeps "Next page" and "First page" for page-specific selection. All, Paid and "Everyone’s expenses" append rows on scroll. Changing a filter starts again at the first page.
- [ ] Paying every claim of a later page shows the first page. Pressing Back while the payment runs leaves you where you went.
- [ ] On a phone, All, Paid and "Everyone’s expenses" show the employee's name under each row.

## Settings

- [ ] Settings › Expenses opens on Options, followed by Categories, Mileage rates, Per diem rates and Exports.
- [ ] "Read receipts with AI" at the end of Options and the one in Settings › Workspace › AI are one setting: change either and the other follows without a reload, and so does what "New expense" › Receipt promises. Receipts attached while it was off are never read later.
- [ ] Someone who may change Expenses settings but not the workspace, and an owner acting as someone else, see no "Read receipts with AI". In a workspace set up with an OpenRouter key or its own agent, the switch is off, can’t be changed and gives the same reason as Settings › AI.
- [ ] In Categories, closing a changed category with ×, Cancel or Escape asks "Discard your changes?"; "Keep editing" stays, "Discard" closes without saving.
- [ ] On a fresh install, Options says "Exchange rates haven’t been fetched yet. People type the rate." Within about five minutes, on any day of the week, the note is gone after a reload.
- [ ] Letters in "Maximum age of a spend" are refused with "A whole number of days, such as 90."
- [ ] In Exports, a sort code of 5 digits or an account number of 7 is refused beside its field; a saved pay-from account shows again after a reload.

## Export

Give two people bank details and leave one without. Submit and approve a claim for each.

- [ ] "Export" offers "One row per claim", "One row per line", "Export in another format…" and "Past exports". An employee without the Finance profile has no such menu.
- [ ] With claims ticked, "Export…" beside "Mark paid" exports only those.
- [ ] Sage 50 with no codes set shows "Empty" cells and says which people, categories and VAT rates have no code and where to add each. "Download" still works.
- [ ] A supplier code added on a person's page, a ledger code in Categories and a tax code in Settings › Expenses › Exports fill their cells in the next preview.
- [ ] QuickBooks Online holds each line's amount without VAT and its VAT beside it, to the penny of the receipt.
- [ ] A bank file asks for the payment date, shows the account it pays from and masks account numbers in the preview. The downloaded file holds them whole.
- [ ] Someone without bank details stops the bank file. "Leave out 1 claim" takes them out and turns "Download" on.
- [ ] On "Paid", a bank file and BrightPay refuse the claims, and Sage 50 takes them.
- [ ] Your own claim stops a bank file when a colleague can pay it.
- [ ] After a download, the same format says "Leave out N claims already exported", ticked; another format doesn't. The claims are still under "To pay".
- [ ] "Past exports" lists the file first, with its format, count, time and who made it. "Download again" makes the same rows in the same order; with a claim deleted since, it says how many are missing.
- [ ] As someone whose Finance profile can't read bank details, a bank file is stopped and names the people whose bank details they can’t see.

Repeat Record, Claim, Pay, Settings and Export at 390 px wide: tabs and tables scroll inside their own strip, the page itself doesn't scroll sideways.
