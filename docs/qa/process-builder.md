# QA: Process builder

A manual check of writing, trying and running a process with no code, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md).
2. Sign in as `owner@example.com` and open `/settings/processes`.
3. Give the owner a manager, or read "Their manager" below as the workspace owner, who acts when there is none.

## The list

- [ ] It lists the built-in processes with the "Built-in" mark and description, and On or Off.
- [ ] A built-in process opens read-only and says that Broccoli runs it itself.
- [ ] "New process" asks for a name and opens an empty draft with no start and no steps.

## Write a request with an approval

Create "Access request" from an empty draft:

- [ ] Start: "When someone sends a form", about the person who sends it, with questions App, Requested role and Reason (text) and Needed until (date).
- [ ] Roles: IT, held by a demo person.
- [ ] Step 1: their manager, "Approved or rejected". Typing `{event.` tokens from the hint into the title fills in the answer.
- [ ] Step 2: IT, after step 1 was answered Approve, "Remind them once if it is overdue".
- [ ] Step 3: the person it is about, answers "It works" and "It does not work" with "Must explain".
- [ ] Step 4: IT repairs it, after step 3 was answered "It does not work". Step 3 is done again after step 4, drawn as a "Do again" connection.
- [ ] While something is missing, "Before you publish" lists it, and choosing a point opens the step it is about.
- [ ] Misspelling a question's name in curly brackets in a title is listed there too.
- [ ] Reloading after "Save draft" shows the same process.

## Preview

- [ ] Each task shows who gets it, when and why, with the rule that found the person.
- [ ] Answering Reject in step 1 leaves the later steps under "Not started or skipped", each with its reason.
- [ ] Answering "It does not work" shows the repair, then the check a second time.
- [ ] Nothing changes elsewhere: Tasks, Runs and the mailbox are the same as before.

## Publish and run

- [ ] Publishing keeps a new process off until "Turn on". It then shows under Requests.
- [ ] Sending the form gives the manager a task whose title has the answers in it. Approving gives IT theirs, and finishing that one asks the person to check.
- [ ] The run under Runs shows each step's person, answer and day.
- [ ] Reloading with a run open shows that run, and Back returns to the list of runs.
- [ ] Change who holds IT and publish while a run is in progress: that run keeps the old person, and a new request goes to the new one.
- [ ] "Turn off" removes it from Requests, and the runs in progress keep going.

## Approval rules

- [ ] Three deciding steps with "2 of 3": in Preview, one No leaves it Pending, two make it Rejected, and two Yes make it Approved. The step left over is skipped.
- [ ] Two deciding steps with "All of them": it stays Pending until both approve. When both go to one person, Preview warns that this is not a second opinion.
- [ ] A step that waits for the approval to be approved starts only then; after a rejection it never does.
- [ ] After a rejection, a step that sends one decider back asks everyone who had not approved again.
- [ ] A step with "Only when" on a form date or choice is skipped, with its condition named, when that does not hold.

## Dates that move

1. In Settings → Custom fields, add the date field "Last working day" to people, and set it for a demo person.
2. Write a process that starts around that date, with one task due before it, one due after it, and one that starts "Not before a certain day". Publish it and turn it on.
3. Start today's runs without waiting for 06:00: in the development database, run `insert into pgboss.job (name, data) values ('processes.startDueRuns', '{}');`.

- [ ] The run starts with the first tasks. The step with its own day is "Not started".
- [ ] Finish one task, move the person's last working day, and open the run: "Update deadlines" lists only the open tasks, each with its old and new date. Closing changes nothing.
- [ ] Confirming moves those tasks. The finished one stays as it was.
- [ ] A start day before the process was turned on starts nothing.

## Something changes

- [ ] A process on "A task's status changes", only when the old status is not Done and the new one is, gives one task when a task is marked done. Editing that task gives no other.

## Phone width

- [ ] At 390 pixels, the list, the builder, a step's settings, Preview, Runs and the request form fit without scrolling sideways.
