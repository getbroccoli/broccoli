# QA: Inventory

A manual check of the inventory catalogue (models, assets, their custom fields and holders) against a development stack.

## Setup

1. Start the stack and explore the demo company as in [QA setup](setup.md); you are the demo's owner.
2. Open Inventory in the left menu, then "Assets". That tab and "Models" show to an Admin, an Owner and whoever holds the "Inventory manager" profile; anyone else sees neither.

## First opening

Start from a company with no assets and no models; the demo company has some.

- [ ] As an Admin, an Owner or an Inventory manager, "Inventory" in the left menu opens "How do you want to start your inventory?" with the left menu still there, and the cards "Import a spreadsheet" (chosen), "Pick common models" and "Start empty". Someone without those rights gets "My assets" and never setup, and `/inventory/setup` is not found for them.
- [ ] "Pick common models" › Continue goes through "Step 1 of 3" to "Step 3 of 3": Category, Manufacturer and Models. Nothing is ticked beforehand, and Continue is off until something is. Back keeps what was ticked.
- [ ] Category lists the company's active categories under their own names: rename Vehicle in Settings › Inventory and make Furniture inactive, and it shows the new name and no Furniture.
- [ ] Manufacturer has a list for Electronic device and one for Office equipment, side by side on a wide screen. With neither ticked the step is left out and Models is "Step 2 of 2".
- [ ] Models groups by manufacturer, or by category where no manufacturer was asked. The first group is open, each head counts its models and the ticked ones, and the arrow on a row shows its manufacturer and category. The button reads "Add models", then "Add 1 model" and "Add N models".
- [ ] Adding shows "N models added" with every bar green. The dark button is "Go to Inventory", which opens Assets; "New asset" beside it opens the New asset page with those models to choose from, and "Import a spreadsheet" opens the import. No asset was created. For someone who may add models but not assets, neither setup page offers the spreadsheet or "New asset".
- [ ] Leaving halfway, by the left menu or a reload, saves nothing, and Inventory opens setup again.
- [ ] "Import a spreadsheet" opens the import over setup; closing it returns to setup. A file with rows that can't be imported lists them first, and Done there leads on. After an import that created assets, setup reads "N assets added" and how many models came with them, and offers "Pick common models", where the imported ones say "Already added" and can't be ticked, and "Cancel" takes the place of "Start empty".
- [ ] "Start empty", on the first page or below any step, opens the empty Assets tab. Inventory opens Assets from then on, also after every asset and model is deleted.
- [ ] On Assets, "…" › "Set up inventory" opens "What do you want to add?" with how many assets and models there are, two cards and Cancel. Cancel returns to Assets and changes nothing.
- [ ] A company with an asset or a model never sees setup by itself.
- [ ] At phone width the cards show no list of points, "Back" and "Start empty" both stay in view beside the main button, and the bar with them stays at the bottom while the models scroll.
- [ ] All of it works with the keyboard alone.

## Models

- [ ] `/inventory` reads "Inventory", "Every asset the company owns: who holds it and where it is.", with the tabs "My assets", "Assets" and "Models", the last two with their count. "My assets" goes back to `/my-inventory`.
- [ ] With no models yet, the Models tab reads "No models yet." and "…" offers "Import…"; once a model exists, "…" also offers Export CSV.
- [ ] On Models, "New model" opens a dialog with Name, Manufacturer, Category and Support contact; saving "MacBook Pro 14" by "Apple" in "Electronic device" opens the model's page and toasts "MacBook Pro 14 added". Under Category it says "Leave empty to sort it later."; a model saved with no Category is in "Other". Saving with no Name shows "Fill this in." under Name.
- [ ] The model page has the tabs Details, Assets (with its count) and History; Details shows Name, Manufacturer, Category, Support contact, Support instructions and Attachments with "Add file", each part set apart by the same gap as on the asset page.
- [ ] Add "Ford Transit Custom" by "Ford" in "Vehicle" too; the Models tab footer reads "2 models".

## Assets

- [ ] With no assets yet, the Assets tab reads "No assets yet."; a new model's own Assets tab reads "No assets of this model yet."
- [ ] On Assets, "New asset" opens a dialog with Model ("Not listed? Type its name to add it."), Tag ("Leave empty for the next number."), Serial number, Location, Purchase date, Purchase price and its Currency. Saving with no Model shows "Choose one." under Model.
- [ ] Saving a MacBook Pro 14 with the tag empty opens "MacBook Pro 14 · 00001": status "In stock", no condition, category "Electronic device". Its History starts with "You added this record".
- [ ] On New asset, typing "Old monitor" in Model offers "Add “Old monitor”", with the keyboard too. It adds the model under Other at once and picks it, and the asset saves with nothing else filled in. A name that is already listed is not offered again. Whoever may not add models gets no hint and no "Add".
- [ ] Filter and sort Assets, scroll down and open an asset: the "Inventory" link above the title, and the browser's Back, return to the same tab, view, filters, sort and place in the list, at both widths. The asset opened from a copied link has the same link, to Assets.
- [ ] A new asset with tag `00001`, or an existing tag in other letter case, says "Tag 00001 is taken." under Tag and keeps the dialog open; emptying the tag saves it as `00002`, and `12` is saved as `00012`.
- [ ] The asset page shows Holders ("No holders yet." with "Hand out", which opens the same dialog as the button in the header; no "…" menu above it), Attachments ("Add file", and "The holder and their manager see the files added after the hand-out.") and History; at the side Status, Category, Tag, Model, Serial number, Location, Condition, the category's fields, Purchase date, Purchase price and its currency, Warranty until, Labels and Notes.
- [ ] New asset with a model and a serial number another asset of that model has says "Serial number … is already on asset 00001." under Serial number and keeps the dialog open.
- [ ] Saving -1.00 as the Purchase price on the asset page or in New asset is refused with "Purchase price must be 0 or more." and the old price stays; 0.00 saves.
- [ ] An electronic device shows Operating system and no vehicle fields; setting it to macOS adds "You set operating system to macOS" to History.
- [ ] A Ford Transit Custom shows VIN, Registration, Model year, Fuel, Insurer, Insurer contact and Policy number and no Operating system; each saves as you go and appears in History by its label.
- [ ] In Settings › Fields & labels › Custom fields, add a text field, a person field and a yes/no field to Assets, and a number field with "Show only when Category is Office equipment". Every asset page shows the first three after the category's own fields, and only office equipment shows the number. Each saves as you go and appears in History. Pasting more than 1000 characters into an empty text field says "Use at most 1000 characters." and Undo empties it again. Made inactive, a field leaves the page. The page a holder opens from My inventory doesn't show them.
- [ ] "…" › Delete opens "Delete this asset?" with "Its files are deleted with it. This can't be undone."; Cancel keeps the asset, Delete removes it and returns to the list. An assigned or reserved asset's menu has no Delete, for anyone. For an asset with earlier holders the dialog says "This asset has been handed out before, so it can't be deleted. Retire it instead." A model asks "Delete this model?" the same way; one with assets says "This model has assets, so it can't be deleted. Move them to another model first."
- [ ] "…" › Set status (a cube icon) lists In repair, Lost and Retired for an asset in stock, each with its icon; In repair changes the status and History reads "changed status In stock → In repair"; from In repair it offers In stock.

## The list

- [ ] The list has the columns Asset, Category, Status, Holder, Return by and Location, statuses as pills (In stock grey, Reserved amber, Assigned green, In repair amber, Lost red, Retired grey) and the footer "N assets".
- [ ] The filter searches tag and serial number: `C02XG` leaves "1 asset".
- [ ] All, In stock, Reserved, Assigned and Overdue filter the list; Reserved has the columns Asset, Category, Reserved for, Reserved from and Location, soonest first; Overdue lists an assigned asset whose return date has passed, with the date in red, and not one due today. Its chips show only "Status is any of Assigned": no "select…" and no Return by date.
- [ ] Leave Overdue open past midnight in London without letting the computer sleep: by ten past it lists the assets that were due yesterday.
- [ ] Holder leaving lists the assets of holders whose last day is set, soonest first, with the columns Asset, Category, Holder and Leaving on; a day already past is red. Set a holder's End date in their People panel to see theirs. Taking the asset back, marking it lost or removing the End date takes it off the list.
- [ ] Group offers Status, Condition and Holder; by Status the headings count the assets of the filtered list, and by Holder the assets in stock are under "No holder". Columns offers Tag, Model, Serial number, Condition, Reserved for, Reserved from, Purchase date, Warranty until and Leaving on besides the shown ones, each on one line.
- [ ] "…" › Export CSV downloads the visible columns, one row per asset.
- [ ] At phone width each asset is a card with the fields that have a value, and the footer stays below.

## Holders

Be an Admin or Owner, or hold the "Inventory manager" profile, and have a demo employee who has joined, such as one you invited, with Mailpit open.

- [ ] An asset in stock shows "Hand out" beside "…"; a reserved one shows "Cancel reservation" and "Hand out"; an assigned one shows "Take back" instead; a reader without update rights sees neither.
- [ ] "Hand out" opens a dialog with Holder, From ("Empty: today. A later day reserves it."), Return by ("For a loan. Empty: as reserved, or theirs until taken back."), Condition ("Leave empty if you didn’t check it."), the note "If you hand it to someone else who has joined Broccoli, they get an email when it becomes theirs." and the button "Hand out".
- [ ] You can hand an asset to yourself; History names you as who did it. A Return by before From, or before today with From empty, says "Return by can't be before <day>."
- [ ] Handing it out from last week until yesterday closes the dialog: Status Assigned, the holder, Since last week and Return by yesterday in red; Location is empty; the asset is in Overdue; History reads "Handed out" with "Handed out to <name>".
- [ ] Mailpit has "<asset> was handed to you" for the holder, with "Return it by <day>." (with its year when it is in another year) and "Open asset"; a holder who has not joined gets no email and the hand out still saves.
- [ ] Handing it out from next week makes it Reserved: the side shows Reserved for and Reserved from, no holder, and the location it had; the asset is in Reserved; History reads "Reserved" with "Reserved for <name> from <day>"; Mailpit has nothing.
- [ ] "Hand out" on a reserved asset to someone else says "Reserved for <name> from <day>. Cancel the reservation first." under Holder; to the same person with a later From it moves the day, and with From empty it hands it over now.
- [ ] "Cancel reservation" puts it back in stock at its location; History reads "Reservation cancelled".
- [ ] On the day, by just after 06:00 in London, a reserved asset is Assigned to its person, who gets "<asset> was handed to you". A removed person's, or one's whose last day has passed, is In stock instead. To check without waiting, set `inventory_assets.reserved_from` to today in the database, then `update pgboss.schedule set cron = '* * * * *' where name = 'inventory.handOutReserved'`; it runs within two minutes, and restarting the app puts the schedule back.
- [ ] "Take back" opens a dialog with Until ("Empty: today."), Condition back ("Leave empty if you didn’t check it."), Kept at ("Empty: no location. An admin adds locations in Settings."), the note "Mark lost if it never came back.", and the buttons "Mark lost" and "Take back".
- [ ] Hand out or take back with no condition keeps the asset's own; one that had none stays empty. Taking it back with no place puts it back in stock with no location, and History leaves out "kept at"; taking it back as Worn at London office makes it In stock, Worn, at London office, out of Overdue; History reads "Taken back" with "Taken back from <name>, worn, kept at London office"; Mailpit has "<asset> was taken back" with "It came back worn."
- [ ] The Holders table lists each holding newest first, the latest recorded first when two are from the same day, with Holder, From, Until ("Now" while held), Condition ("Good → Worn" once back, "Good → Not recorded" when nobody chose one then, empty when neither was chosen) and Returned (a Returned or Lost badge).
- [ ] Hand out from before the last return marks From with "From can't be before <day>, when the last holder gave it back."
- [ ] "Mark lost" first opens "Mark this asset lost?" over Take back, with its own Until ("The day you noticed. Empty: today."); Cancel returns to Take back and changes nothing. A day after today says "Pick today or an earlier day." under it. Confirming closes both dialogs and makes the asset Lost with no location and keeps its condition; the holding's Returned reads Lost; Mailpit has "<asset> was marked lost" reading "It is no longer in your name. If you find it, hand it in."
- [ ] On an assigned asset, choosing a Location says under the field "This asset is handed out. Take it back to set its location."; once it is taken back, the choice saves.
- [ ] In People, "Remove <name>" for a person who holds two assets warns "<first name> still holds 2 assets. Take them back in Inventory first, or they stay assigned with no holder."; it still lets you remove them. After one is taken back it says 1 asset; for a person who holds none there is no warning.
- [ ] Remove a person who still holds an asset: the asset stays Assigned with no holder, and "Take back" or "Mark lost" frees it. History reads "Taken back from a removed person, worn, kept at London office".
- [ ] In Settings › Permissions › Test permissions, Act as the holder: `/inventory` lists only their asset, and its page is read-only.
- [ ] Only for whoever reads every asset: Notes on the asset, and in its holdings, are left out of the page, list, history and export for everyone else, holders and managers included.
- [ ] Under Notes the page says "The holder and their manager can't see notes.", and the editor has no image button: an image would join the attachments, which the holder reads.
- [ ] Only for whoever may update every asset: Purchase price is left out of the page, history and export for everyone else, holders and managers included. Acting as the holder, the page has no Purchase price row, nor any other empty field.
- [ ] Someone whose custom profile may change only their reports' assets sees no Purchase price or Notes on a report's asset, not even as empty fields. After they save another field, an Inventory manager still sees the old price and notes.
- [ ] Acting as the holder, the model page's Assets tab counts none of the stock.

### Several at once

Tick assets in the list: some in stock, one assigned to someone, one retired.

- [ ] "Hand out" in the bar opens "Hand out assets", with Holder, From, Return by, Condition and the note "If you hand them to someone else who has joined Broccoli, that person gets one email." Above the buttons it says "N of M assets will be handed out." and "Left out: 1 assigned, 1 retired."; the lists "Left out" and "Will change" name each asset.
- [ ] Without a holder nothing is sent: Holder gets a red border, "Choose one." and the focus. Condition may stay empty ("Leave empty if you didn’t check it."). You are among the people offered.
- [ ] Handing out says how many were handed out and left out, "Back to assets" returns to the list with the new statuses, and Mailpit has one email that names every asset handed over.
- [ ] A From before one of the assets last came back is refused under the date with a sentence naming that asset, and nothing changes.
- [ ] "Take back" leaves out assets in stock and retired; each person who held some gets one email.
- [ ] "Set location" leaves out assigned assets and, once a location is chosen, those already there; "No location" clears it.
- [ ] With a reserved asset ticked too, "Hand out" and "Take back" leave it out as reserved, and "Set location" moves it and keeps who it is reserved for. "Hand out assets" takes no From after today: assets are reserved one at a time.
- [ ] When none can be handed out or taken back, the fields are gone: "Nothing here can be handed out.", each asset with its reason, and Back. On Set location the button is disabled instead, as another location may still work.
- [ ] When someone else handed the assets out meanwhile, the answer is "Nothing was handed out." with the reasons.
- [ ] Ticking more than 100 shows "Select 100 rows or fewer to do this at once.".
- [ ] All three work with the keyboard alone, and at phone width the lists sit between the fields and the buttons.

### Files from before

- [ ] Add a file to an asset, hand it out, then add another. The holder and their manager see only the second, on the page and by a copied link; an inventory manager sees both.

### A manager limited to their team

Give someone with reports a profile that may update assets of their reports only.

- [ ] They see "Take back" and Set status for an asset a report holds, and can use both. After Take back or Mark lost the asset is out of their reach, so they land on Inventory with "Asset taken back." or "Asset marked lost." Changing the tag is refused with "Only someone who manages every asset can change a tag." Another team's asset is not found, and in a bulk change they can't reach it.

## Import

Be an Admin or Owner, or hold the "Inventory manager" profile. AI is off, so columns match by header name. A sample sheet has about 40 assets, a few model names that are not in the catalogue yet, and holders named by work email. Have a "London office" location for the rows that stay in stock.

- [ ] On Assets, empty or not, the dark button is "Import a spreadsheet" with "New asset" beside it; "…" has Export CSV and "Set up inventory". Whoever may not add assets sees neither button.
- [ ] The dialog is "Import assets", with the steps File, Columns and Review. Choosing a file does not save anything yet.
- [ ] Columns read "Matched by name", and say AI is off. Model, Tag, Holder, Since, Location and the Model manufacturer and Model category columns are matched. Columns headed just "Manufacturer" and "Category", as Export CSV writes the latter, match them too. Holder reads "Matched by work email". A tag typed `42` is saved as `00042`. The columns step does not say the tag will be padded.
- [ ] However wide the file, the Check column stays in view on the right of Review. At 390 px a long problem wraps, and the row's number and tag stay visible beside it.
- [ ] Review lists each missing model as new, once, and the ready rows. It does not report "No model" for a name the catalogue lacks. An unknown category name or an unknown holder email is a problem on its row.
- [ ] A sheet with "Purchase price" and "Purchase price currency" (or just "Currency") matches both. A row in the company's currency is ready; one in another reads "Purchase price: “1000.00 EUR” is in another currency". So does a `$12` cell at a company in pounds. A currency cell that holds a number, such as 200, beside an amount refuses its row.
- [ ] Approving creates the ready rows and skips the problem rows. The list shows the new assets: a row with a holder is Assigned to that person, a row without one is In stock at its location.
- [ ] An assigned asset's Holders list has one open holding, and History reads "Handed out to <name>". Mailpit has no mail from the import.
- [ ] Importing several hundred assets keeps the page usable: the list behind catches up a few times while they are saved, not once for each asset.
- [ ] A tag the sheet left blank is the next free number, and it skips a number an earlier row already typed. `42` is saved as `00042`. Review shows a tag another asset holds as "Tag 00042 is taken." and one used twice in the file as "Tag LAP-9 is in this file twice."; those rows are not created. A short number typed after a blank row took that same number is refused only on approving. A model that only refused rows name is not added to the catalogue.
- [ ] Dates that could be day or month first, such as a column with only 05/01/2026, are not guessed: each row reads "Purchase date: can’t read the date “05/01/2026”. Write it like 2026-01-31". One date such as 31/01/2026 in the column settles the order for all of it.
- [ ] Review also shows a holder who is you, a Since after today, a Return by before Since, and a Location on a row with a holder.
- [ ] A blank Model category on an asset row files that new model under Other. Models "…" also offers Import. A Models spreadsheet with an empty Category cell stays a problem, because that field is still required.
- [ ] With Other inactive, a row whose new model has a blank Model category reads "New model not added: This model needs a category. Choose one in Models." in Review, and adding a model by typing its name on New asset is refused with "This model needs a category. Choose one in Models." A row that names an inactive category reads "No model category “X”", or "No category “X”" in a Models spreadsheet.
- [ ] Importing the same Models spreadsheet again creates nothing: each row reads "There is already a model called <name>.". A name twice in one file reads "<name> is in this file twice." on the later row. New model refuses a taken name on Name with the first sentence, and renaming a model with "Another model already has this name."
- [ ] Importing the same Assets spreadsheet again, with serial numbers and no tags, creates nothing: each row reads "Serial number <number> is already on asset <tag>.". Rows without a serial number, or with "n/a", are ready and are added again. The same number on another model is ready too.
- [ ] An Excel workbook keeps what its number formats show: a serial number formatted `000000` imports as `000071`, a purchase price formatted in euros is refused as another currency when the company uses pounds, and a price a formula calculates reads without a long tail of decimals.
- [ ] A CSV serial number written as `="00123"`, as Excel keeps leading zeros, imports as `00123`.
- [ ] Importing as someone who may add assets but not update every asset: a row with a holder reads "You can't hand out assets, so leave Holder empty." in Review.
- [ ] On a phone, Columns shows each file column with its example under it and the whole field picker beside it.
- [ ] "macbook pro 14" finds the model MacBook Pro 14, whatever its capitals, instead of adding a second one. An inactive option of an admin's choice field is a problem on its row.
- [ ] With an admin's field matched, make that field inactive in another tab and press Create: the sheet goes back to the File step and reads "A field you matched is no longer there. Choose the file again."
- [ ] With an admin's text field on Asset mapped, a cell over 1,000 characters is a problem that names the field ("Supplier: Use at most 1000 characters") and its asset is not created. A cell with a line break is ready and saves as one line.

## Editing an asset

Open one asset in two browsers, as the owner and as an Inventory manager. Add a choice field with one inactive option to Assets.

- [ ] Changing Tag and pressing Tab moves on to the next field at once, also while the save is still running, and nothing typed is lost.
- [ ] While text is being typed into Serial number or Purchase price, a save of the same field in the other browser does not replace it. Leaving the field saves the typed text; Escape shows the other person's.
- [ ] An inactive option shows on an asset that holds it, and no other asset offers it. The list's filter still does.
- [ ] Someone whose profile may change only some fields sees the others greyed out, not refused after typing.
- [ ] In New asset, Enter in Purchase price saves. After a refused Save the cursor is still in the same field, and Tab goes to the next one.

## My assets and My team

Sign in as an employee who holds an asset, as their line manager, as another employee, and as someone who holds the Inventory manager profile. The asset's model has a support contact and support instructions, and the asset has a purchase price and a file.

- [ ] The left menu lists Inventory once for every signed-in person, at `/my-inventory`, and highlights it there, on `/inventory` and on an asset's or model's page.
- [ ] For the Inventory manager, an Admin and an Owner, `/my-inventory` also has the tabs "Assets" and "Models", which open `/inventory` on that tab. A saved link to `/inventory?tab=assets` or `/inventory?tab=models` still opens the right tab.
- [ ] `/my-inventory` reads "Inventory" and "What the company gave you, and how to get help with it.", with the tab "My assets". "My team" shows only when a report holds an asset, and then it counts those assets. With none, the tab is absent. It stays if the viewer then narrows that list to none, so they can clear the view, search or filter.
- [ ] My assets lists the assets the person holds, columns Asset, Since, Return by and Condition, and the footer "N assets". It has no Filter pill: a page can have only one, and My team uses it. With none, it reads "Nothing is in your name yet."
- [ ] A row opens `/my-inventory/<tag>`. The title is the asset's name. There is no subtitle. The link above the title returns to `/my-inventory`. An unknown tag, or a tag the person cannot read, is not found.
- [ ] Support reads "From the model", the model's instructions and its support contact, left out when the model has none, and a secondary "Manuals on the model page" button opens that model. Its attachments are the manuals, and Delete stays hidden.
- [ ] Attachments lists the asset's files and the holder can download one. Another employee cannot open the asset or its file.
- [ ] The side shows Status, Holder, Since, Tag and Condition, and a return-by date, a serial number, a category field or a warranty date when the asset has one. Empty ones are left out. There is no purchase price, no History, no Holders list, and no Hand out, Take back or menu.
- [ ] An image in the model's support instructions shows in Support for the holder and their manager.
- [ ] My team, for a line manager, has the views All and Overdue and the columns Holder, Asset, Since and Return by. It lists what their reports hold, not what they hold. An overdue return date is red. A row opens the same asset view, still read only.
- [ ] An Inventory manager's `/my-inventory` has no My team tab. They read every asset, so none count as a report's.
- [ ] Acting as the holder or their line manager, the asset's History may say that Holder changed, but names no earlier holder, in the change or its reason. As the Inventory manager, both show the name.
- [ ] The hand-out email's "Open asset" opens `/my-inventory/<tag>`.

## Labels

Have at least three assets of two models. Be an Admin or Owner, or hold the Inventory manager profile.

- [ ] On Assets, tick three rows. A bar reads "3 selected" with "Hand out", "Take back", "Set location", "Print labels" and Clear. The side panel does not open.
- [ ] "Print labels" opens "Print 3 labels", "From your selection in Assets", with Back and Print. The preview shows those three labels first, each with a QR code, the company name, the model and the tag.
- [ ] Each QR code opens that asset's page.
- [ ] The asset's "…" menu has "Print label" between Set status and Delete. It opens one label for that asset, without the line "From your selection in Assets".
- [ ] "Label sheet" offers "A4, 21 a sheet (63.5 × 38.1 mm)". "Start at label" is 1. The hint reads "Skip labels already used on a half-used sheet." Company name and Model are ticked. The note reads "The QR code opens the asset's page in Broccoli. Whoever scans it needs the right to read the asset."
- [ ] Unticking Company name and Model removes those lines in the preview and in the printout.
- [ ] Start at label 20 puts the first two labels in the last two places of the first sheet and the third on the next sheet.
- [ ] Print shows only the labels, one A4 page per sheet, with no app shell.
- [ ] With more than one page of assigned assets, open Assigned and tick the header, so the bar offers "Select all <count>". In another browser, take back an asset from the second page: the bar then offers one fewer, and choosing it leaves that asset out of Print labels. Taken back after all were chosen, it leaves the selection too. The same after the first browser was offline while the asset was taken back.
- [ ] A label with a 40-character tag, a long company name and a long model name keeps the whole tag inside its label; the company and the model stop after two lines.
- [ ] Ticking more than 100 and Print labels shows "Select 100 rows or fewer to do this at once." and stays on the list.
- [ ] An address with an unknown id, or Inventory turned off, is not found.
- [ ] At phone width the preview fits or scrolls and the options sit below it.

## Settings › Categories

Sign in as the owner. AI is off. Have one vehicle asset, so the count and the rename have something to show.

- [ ] Settings lists Inventory. The page reads "Inventory" and "The kinds of assets your company keeps.", then "Categories" and "Add category".
- [ ] The list header is "CATEGORY". Electronic device reads "Fields: Operating system". Other reads "No own fields". Each row shows how many assets it has, such as "1 asset" or "2 assets".
- [ ] "…" is "Actions for <name>". On the first row "Move up" does nothing and "Move down" is available. Moving Vehicle up keeps that order after a reload.
- [ ] A row opens a drawer titled with the category's name, "Category · N assets", Name, Active, and "Fields shown for this category". Vehicle lists VIN and the other vehicle fields, each marked "Inventory". The note reads "Add your own in Custom fields with "Show only when Category is <name>"." Custom fields is a link. Cancel closes it. Save shows "Category saved."
- [ ] Renaming Vehicle to "Company car" shows that name on the vehicle asset.
- [ ] "Add category" asks only for a name. Saving "Lab equipment" shows "Category added." and a new model can use that category.
- [ ] An empty name cannot be saved. A name already used, in any case, says "There is already a category called <name>.". The field stops at 60 characters.
- [ ] Closing the drawer with ×, Cancel or Escape after a change asks "Discard your changes?"; "Keep editing" stays, "Discard" closes without saving.
- [ ] Making a category inactive keeps its models and assets, shows an "Inactive" pill, and a new model's Category choices omit it. Saving a model into it says "This category is inactive: choose another."
- [ ] With a category's drawer open in two tabs, make it inactive in one and rename it in the other: it stays inactive.
- [ ] There is no way to delete a category.
- [ ] An inventory manager sees no Inventory item in Settings. Opening `/settings/inventory` sends them to a settings page they may open, or home.
- [ ] At 1440 and at 390 the page and the open drawer fit the width. "N assets" stays on the row, and "…" stays on screen.

## Agent

A person connects an agent with read access, and an inventory manager has handed them a laptop. A second token is created with Time off only.

- [ ] The agent's instructions say to list the assets they hold with `inventory_list_my_assets`, and to find an asset or who holds it with `inventory_find_assets` by tag, serial number or model name. They do not offer handing out, taking back or editing.
- [ ] `inventory_list_my_assets` lists only the assets that person holds, with tag, model, category, status, holder and support contact. The answer has no purchase price and no earlier holder.
- [ ] `inventory_find_assets` with the laptop's tag, with `42` for tag `00042`, with `42` for a tag saved as plain `42`, and with the model name, returns that asset and who holds it. A query with no readable match returns no assets and "No asset you can see matches "<query>"."
- [ ] An employee finds assets they or their reports hold, and not stock or another team's. An inventory manager finds stock too.
- [ ] Someone with no employee record gets an empty list and "You have no employee record in Broccoli."
- [ ] A token whose areas omit Inventory is refused `inventory_list_my_assets` with "This token does not reach inventory." The area list names Inventory.

## Demo

Explore the demo, then open Inventory by its address. You are Oliver Bennett.

- [ ] Models lists about eight models, including MacBook Pro 14, Dell XPS 13, iPhone 15, Dell UltraSharp 27, Ergonomic office chair, Ford Transit Custom, Hi-vis jacket and Office key card. Support contact is `it@example.com`.
- [ ] Assets lists about thirty, with tags `00001` onwards. About twenty are Assigned, including Oliver's MacBook Pro 14 and iPhone 15. One return date is already past. One asset is In repair. The rest are In stock at London or Manchester.
- [ ] Serial numbers look like `DEMO-0001`. No purchase price shows on My assets. No hand-out email arrives.
- [ ] Daniel Okafor's engineers hold laptops, so My team has rows for a manager of those engineers.
- [ ] Exit demo leaves no assets, holdings or models, and the seeded categories remain. A second demo starts tags at `00001` again.
