# Product constitution

How Broccoli should feel to the people who use it. Most of them work in a small company and are not technical, so a screen should make the next step clear and leave the decisions to them. Read this before you design or change something a person sees. The rules for code are in [code quality](code-quality.md), our words in the [thesaurus](thesaurus.md), and who may see and do what in [permissions](permissions.md).

1. **Open with a short setup when a module needs one.** Some modules need starting data or a few choices before they are useful. The first time such a module opens, it asks for them instead of showing an empty page. The setup can add starting data or set settings, and everything chosen there can be changed later in the module or its Settings. A module that works without a setup has none ([RULE15](code-quality.md#code-shape)).
   - Why: people start using a module without first finding and understanding its settings.
   - Example: Documents first asks whether to keep files in simple folders or in categories. Categories can be added, changed and deleted later in Settings › Documents.
2. **Ask only what a person has to decide.** Otherwise save it, or pick a sensible default, and make it easy to change back.
   - Why: every needless question or button slows people down.
   - Example: a list view saves its filters, sort and columns by itself, and "Reset to default" brings a built-in view back.
3. **Opening something creates nothing.** A record exists only once there is something to keep.
   - Why: people can look around safely, and lists hold only real things.
   - Example: New expense makes a draft only after someone adds a receipt or fills in the form.
4. **Keep a module in one place.** It has one menu entry, and other people's records are tabs inside it, for those who may see them.
   - Why: people look for "Expenses", not for who manages them.
   - Example: in Expenses, Finance sees "Everyone’s claims" beside "My claims".
5. **The same thing looks and works the same everywhere.** Use the lists, filters, forms and buttons Broccoli already has before making a new one; the [page reference](develop/page-reference.md) lists the parts.
   - Why: what someone learns in one module works in the next.
   - Example: People, Documents, claims in Expenses and assets in Inventory are all filtered with the same filter bar.
6. **Use plain words, and show only what helps.** Say what happens to people's work, not how the system does it. Avoid both a crowded screen and one so bare that people have to guess.
   - Why: people decide faster when they understand the whole screen.
   - Example: publishing in Studio says "Updating your data" and "Broccoli pauses for about a minute while it updates", not that a database migration runs.
7. **Broccoli suggests, a person decides.** AI, matching and agents do the tedious part, but what is uncertain waits for a person.
   - Why: a wrong guess about someone's data is hard to notice later.
   - Example: when a staff file and Slack give someone different job titles, the import review shows both and the owner picks one.
8. **A default never sends out a company's data.** When a new feature would send data outside Broccoli, it stays off for a company already using Broccoli until an admin turns it on. In setup, nothing is on until the person continues.
   - Why: people trust Broccoli with staff data, and an update must not change where it goes.
   - Example: AI receipt reading is a visible choice in setup, and stays off for a company that was set up before it existed.
9. **Off means gone, not deleted.** A module that is off disappears from the menu, its pages and Settings, and its data is kept.
   - Why: a company sees only what it uses, and can change its mind.
   - Example: turn Time off off in Settings › Manage modules and on again, and the same requests are back.
