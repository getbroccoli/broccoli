# QA: Departments

A manual check of managing departments in Settings, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md).
2. Sign in as `owner@example.com` and open `/settings/departments`.
3. The demo company has no departments, so the table starts empty. Add "Engineering" with "New department" before the checks that need a person in one.
4. Set a person's department in their panel's Department picker, or in the development database. For the database, open it with `docker compose --project-name <the broccoli-dev-… project of this checkout> exec postgres psql -U broccoli broccoli` (`docker compose ls` lists the project), then run this with any demo employee's email:

```sql
update employees set department_id = (select id from departments where name = 'Engineering') where email = 'priya.shah@example.com';
```

To take them out again:

```sql
update employees set department_id = null where email = 'priya.shah@example.com';
```

## The table

- [ ] The Settings menu lists Departments under Areas, after Locations, not under System.
- [ ] The description reads "The parts of the company people belong to. Each person is in one department at most."
- [ ] With no departments, it reads "No departments yet. Add one with New department."
- [ ] After adding Engineering with "New department", the table lists it with columns Department and People, and a colour dot before its name.
- [ ] Under the table, the footer reads "Each department keeps one colour on the org chart and in the People list."
- [ ] At phone width the table fits its box without scrolling sideways.

## A department

- [ ] Clicking a row, or its name with the keyboard, opens the department over the table at `/settings/departments/<id>`: a header tile with a colour square in the department's colour, its name and "1 person", Name with the helper "People's history keeps the old name after a rename.", and the footer.
- [ ] With nothing changed there is no save line and Save is disabled.
- [ ] Renaming to "Engineering & Platform" shows "Saving renames Engineering to Engineering & Platform."; Save closes the stack, toasts "Engineering & Platform saved." and the table shows the new name.
- [ ] A blank name shows "Enter a name."
- [ ] An unknown id, such as `/settings/departments/00000000-0000-4000-8000-000000000001`, says "This department could not be found."
- [ ] At phone width the stack is full screen with its footer at the bottom.

## New department

- [ ] "New department" opens an empty stack titled "New department", with a building icon in place of the colour square, no rename helper, and no save line until a name is typed.
- [ ] Typing "Finance" shows "Saving adds Finance."; Save adds it to the table with "0" people and toasts "Finance added."
- [ ] Opening "New department" again and typing "engineering" is refused on Save with "There is already a department called engineering.", and the stack stays open.

## Leaving and deleting

- [ ] Closing with ×, Cancel or Escape after a change asks "Discard 1 unsaved change?"; "Keep editing" stays, "Discard" closes without saving.
- [ ] "Delete department" shows only on a department with nobody in it; it removes it, closes the stack and toasts "Finance deleted."
- [ ] With a person in it, its row shows "1" in People and its header "1 person"; it shows "A department can be deleted once nobody is in it." instead of the button.
- [ ] Setting the last person's department to null in the database and reopening it offers "Delete department".

## Access

- [ ] Signed in as an employee who is not an admin, `/settings` and `/settings/departments` redirect to Today.
