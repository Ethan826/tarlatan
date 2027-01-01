# Coordinating a session

This page is for the person or agent who runs tarlatan's commands for
the owner, called the coordinator. The [README](../README.md) lists the
commands and [how it works](how-it-works.md) says what each one decides.
This page puts them in the order a session uses them, says where each
result is written, and names the refusals a coordinator meets most and
what to do about each. Names in angle brackets are yours; `tl` stands for
`bun <tarlatan>/src/facade/main.ts --config <file>` or the wrapper you
run it through.

## Before a session

Run `tl --version` through the wrapper you intend to use and confirm it
reports the expected release. An identity containing `+dev.` identifies a
development checkout. An unverified identity gives the reason on the same line.

Write the task as a file in the target repository and commit it. A
session hashes its task at `session open`, so a change to the file
afterward means a new session. A task that converges states:

- the problem with what was observed, and the files and lines involved;
- its input domain: which inputs and repository states the change must
  handle, and what it does outside them;
- the table of inputs that rule 1 of [When gate reviews keep finding
  faults](#when-gate-reviews-keep-finding-faults) describes, for each
  boundary that needs one;
- its rulings, numbered, each saying who decided it;
- its tests as a table, each row a fact and a counterexample the test
  must not pass;
- a line that starts with "Invented procedures:" and then says "none", or
  names each one and its review (see below). Fill it in before the prose
  review and the task review;
- the steps, the rules the agent works under, and when it is done.

When a test guards a file that the project writes itself, such as the
backlog, the task gives the one form that the file may have. The test
parses that form and rejects everything else. Before you record the form
in the task or in a ruling, try it on every real file that the test will
judge. In dogfood-57 the task asked for a Markdown parser instead, and
two reviews found eight ways around the test.

When you invent a procedure for a ruling in the task file, such as a rule
that decides which logged changes a tree includes, do three things before
the task review:

1. Say in the ruling that you invented the procedure.
2. Search the source of the repository the task changes for a rule that
   already answers the same question. Say in the task whether your procedure
   replaces that rule, reuses it, or leaves it in place, and why.
3. Run the `adversarial-procedure-review` skill, one of the owner's own
   skills, on the procedure. Put the procedure's claims, known limits, and
   open items in the task. Do not send a procedure that the skill rejects to
   the task review.

When the procedure then changes in what it decides, have another agent, one
that has not read any version of it, try to break the new version. Do this
before the task review, or, if the change comes later, before the next
`implement`, `review`, or `correct`. A change of wording alone does not need
it.

When you report that a brute-force check of the procedure passed, say which
of its properties could have failed, and which cases it leaves out.

If the text of the task also gets a prose review, run the procedure review
first, so that the prose reviewer reads the rules in their final form.

The coordinator proposed and worded these rules about invented procedures,
and the owner agreed on 2026-12-28 to what they ask for. In dogfood-56 the
coordinator had not marked a procedure as invented. An adversarial review
found faults in it, and nobody but the coordinator read the changed version
before the task review. The owner agreed to the line in the task on
2026-12-31, after the coordinator had twice noticed an invented procedure
too late. A target can ask for more: tarlatan's `AGENTS.md` also requires a
look at the prior-art lessons.

Before you write in a ruling how tarlatan or the target behaves today, check
it as [Stating how something behaves](#stating-how-something-behaves) says.

Bring the supervisor worktree to the commit that contains the task before
anything reads it. `task review` and every launch read that worktree
and never your checkout, so a stale worktree gets a stale review.

Then run the task review and record the owner's answers:

```sh
tl task review [--client claude|codex] <task file> [--include <design file>]... > task-review.out 2>&1
tl task ruling add --task <task file> --text <answer> --settles <opId>:<findingId>...
tl task status <task file>
```

Choose the reviewer with `--client`, or set `taskReview.client` in the
configuration. The default is Codex. The chosen client needs a version pin.
Claude uses its read-only session review profile and needs no Codex login.

Both task-review briefs list cited paths outside the worktree and paths
with a protected name, from the task and its rulings in force. The
reviewer checks which paths the implementer must read or change. Any
required outside input or protected edit belongs among the findings.
Keep required inputs inside the worktree and arrange protected edits
with the coordinator.

The findings are in `<stateDir>/task-review.<opId>.last-message.txt`,
with a JSON block at the end. When you revise the task to answer them,
the task's digest changes and the review no longer matches the task.
`session open` then prints `task review: no usable review`. That line is
expected. To record that the findings were answered, add a ruling with
`--settles` for each finding, recorded against the revised file; `task
status` shows it in force on the current digest.

### Planning sessions

Every fourth session on the tarlatan repository itself is a sweep slice,
under the rule in [the backlog](backlog.md), and the coordinator keeps
the count in the backlog's preamble.

The configured default assignment of clients to roles changes only when
the owner rules on it at a release train ([Releasing](releasing.md)), on
evidence in the train's docket, and the coordinator records the ruling. The
default never changes for one task. The coordinator proposed this rule,
and the owner agreed on 2026-12-25. It covers only the default. A choice
of clients for one session at `session open`, and a departure for one
launch with its `--reason`, follow [The loop](#the-loop) as before.

## The loop

```sh
tl session open --tranche <id> --task <task file>
tl implement --waive            > implement.out 2>&1
tl review --waive --attest      > review1.out 2>&1
tl correct --findings <file> --waive --attest > correct1.out 2>&1
```

Open with no client flags. The configuration's `clients` block records
the session's policy: who implements and corrects, who reviews first,
between rounds and at the gate, and on what scope
(see the default schedule in [how it works](how-it-works.md)). A review
launched with no flags runs what the schedule owes; restating the
schedule with `--reason` is refused with `NoDeparture`.

After a correction, the schedule owes the review between rounds, which
by default reads only the changes since the last review. When a review
passes and no gate review stands yet, the gate is owed: a review of the
whole tree by the gate client. `tl next` then prints `gate owed:
<client>; the review below is the gate review`, and a further
`tl review` with no flags runs it. The clients chosen at `session open`,
such as `--gate-reviewer claude`, are part of the schedule, so a gate
launched with `--client`, `--scope whole` and a `--reason` that restates
the schedule is refused with `NoDeparture`. Launch it with no flags.

Before each launch, run `tl next`. It lists every command with
`allowed` or the reasons it would be refused, and names the review the
schedule owes. `tl status` gives the whole state as JSON.

Both also say what became of every finding of the open session, as `tl
account` does. After each finding of the awaited review, `tl next`
prints its disposition, such as `answered, not reviewed` once a
correction has answered it. It then lists the earlier reviews' findings
that still need something and those with a settlement awaiting a review,
and, when
tarlatan can give it, the reason a review did not count ("Findings",
below). In the JSON the reason is the key `notCounted`.
It names any findings copy it could not read, and ends with a count of
every disposition. An earlier review's finding that was overruled,
settled, or answered and then reviewed is only counted, unless a
settlement of it awaits a review; a finding of the awaited review keeps
its line, whatever its disposition. `tl status` and `tl next --json`
list every finding under `findingLedger`. Of the lines that say what may
run, only the `overrule` line depends on this ledger. Read the ledger to
see what is still open before you write the next findings file.

Send each launch's output to a file and read the result at the end of
the file. A launch prints one `{"_tag":"Launching","opId":...}` line on
stderr when it records its intent, then its result alone on stdout; `--follow`
adds the client's stream on stderr. If you lose the terminal, `tl await
<opId>` waits for the same result.

Where each step's output lands, in `<stateDir>`:

| File | Holds |
|---|---|
| `<session>.<opId>.brief.md` | what the agent was told |
| `<session>.<opId>.handoff.md` | the agent's final report |
| `<session>.<opId>.last-message.txt` | a Codex step's last message (a review's findings block) |
| `<session>.<opId>.raw.jsonl` | the client's raw output |
| `<session>.findings-draft.md` | the findings of the last review |

Between steps, run the project's checks on the session's tree with `tl
check`, or record a waiver with `tl check waive --note <reason>`. When
a `checks` block is configured, a review waits for a check or a
waiver (`CheckRequired`). Tarlatan refuses to rerun a check whose setup
failed, with `AlreadyChecked`; `tl check --again` runs it once more.

When the target is tarlatan itself, run every check of the whole project on
GitHub CI. On the owner's Mac, run only quick checks of the files you changed:
their tests, Prettier, the line widths, and the prose linter. Several projects
share that machine. The owner said on 2026-12-29: "ensure everything that can
be offloaded to GitHub compute is", and settled on this split on 2026-12-31.

List only those quick checks in a task for tarlatan itself, because the agents
that tarlatan launches work on the same Mac. An error elsewhere in the project
then shows only when you run the checks on GitHub. The coordinator recommended
this, and the owner agreed on 2027-01-01.

The owner said on 2026-12-25: "I approve standing authority to push to CI
branches and open PRs, and merge, all in order to facilitate this." Read
that as covering two actions: pushing throwaway `ci/` branches, and
pushing or merging changes whose only purpose is keeping the hosted
checks working (the workflow files and `tools/coordinator`). Ask the
owner before any other push.

```sh
tools/coordinator/ci-check.sh <tree> <name>
```

`<tree>` is the id of the session's current tree, which `tl status`
prints. At a landing, `git rev-parse <branch>^{tree}` prints the id.
[The script](../tools/coordinator/ci-check.sh) commits exactly that tree
onto a throwaway branch, `ci/<name>`, pushes it, and waits for the check
workflow: the faster
[`check-parallel.yml`](../.github/workflows/check-parallel.yml) when the
tree contains that file, otherwise `check.yml`. With the parallel
workflow the script also cancels the duplicate `check.yml` run the push
started. The script prints the run's URL and a `RESULT` line, and deletes
the branch when it exits. Only `RESULT completed success` is a pass. The
runners are Linux, so a pass says nothing about macOS.

Before the review, record the run's result, pass or fail, with
[`evidence.py record`](../tools/coordinator/README.md#evidencepy). Save
the script's output to a file, and name the file in an evidence file:

```sh
tools/coordinator/evidence.py record --tl <tl> <evidence.json>
```

The script reads the run's tree, URL, and `RESULT` line, and runs `tl
check waive` with a note that states the result. The review's brief shows
the waiver. A ruling is needed only for a second result of one tree:
`tl check waive` refuses a tree that already has a waiver, so when a run
fails because GitHub stalls and a second run passes, add the second result
with `tl ruling add --text <text>`.

If GitHub is down, or its queue would outlast the session, ask the owner
before you run the full checks locally, and say in the waiver note that they
ran locally. If you run any target's checks yourself, run them on the
supervisor worktree, and keep the machine awake for the whole run: if the
machine goes to sleep during a check, hundreds of tests can fail on timeouts.

### Before the first gate review

A change to a rule can make older statements false, and a review of the
diff does not show them. Before the first gate review, have an agent
search the documents and the comments in the source for statements about
each rule the session changed, and compare them with the code. Correct the
ones that are false, and log the edit with `tl change`.

### When gate reviews keep finding faults

Each gate review may find one more fault, rarer than the last. In
dogfood-58, three gate reviews of the whole tree each reported a new major
fault in `evidence.py`, a small script. The coordinator had fixed the faults
one at a time and had never listed everything the script reads. These nine
rules are meant to end such a series.

Before the first review:

1. Limit what each boundary of the change accepts. A boundary is a place where
   the code takes something from outside, such as a parser, a path, a process,
   the clock, or the environment. First try to define one strict format for
   the input, so that the code can refuse everything else with a single test.
   If one strict format cannot cover everything that the boundary must accept,
   add a table to the task. For each kind of input, the table says what
   produces it and whether the change accepts or refuses it. If a library
   reads the input, the table also says what the library accepts beyond the
   strict format. The adversarial procedure review checks the table. If the
   task invents no procedure, ask the owner whether you may start that review
   for the table alone.
2. Run a list of ordinary and odd inputs through the change. If the change
   replaces old code, run the same list through the old code too, and explain
   each difference.
3. When the session opens, agree with the owner on the number of gate reviews,
   and on what you will do if one finds only gaps in tests, comments, or
   documents. Do not count the first review, which `tl` treats as a gate
   review in the default schedule. For gaps, you could for example overrule
   those findings and leave them to the next session. Write the agreement in a
   dated file outside the worktree, and add it to the session record after the
   close. Do not put it in the task or in a ruling. Reviewers read the task
   and the rulings, and might then report less.

During the reviews:

4. At the first finding on a boundary, list every operation there: each file
   the code opens, each process it starts, and each text it parses. Check each
   operation for the same kind of fault, try other odd inputs on it too, and
   write down the inputs you tried. Finish the list and these trials before
   the correction and before any further gate review, so that one correction
   covers all the faults you find at that boundary.
5. Define each severity in the task, since the reviewer's brief does not, keep
   that definition for every review, and never change the severity that a
   reviewer gave.

When you must stop:

Stop and ask the owner when the agreed number of gate reviews is used up and
the last one has findings that your agreement under rule 3 does not cover.
Stop earlier if the session passes about ten rulings, or if the major findings
of a gate review are about kinds of input that nobody had considered. Also ask
him about every major finding of a gate review before you correct it or
overrule it, even when agreed reviews remain. Give him all the open findings
at once, with their severities, and tell him which of his earlier rulings
apply. The session stays open until he answers.

6. For each finding, the owner can choose to:
   - overrule it;
   - take the part that has the fault out of the change;
   - allow one more round, for which you give him the cause and a plan;
   - close the session and start again from a revised task.
     `tl session close --unconverged` works only when the last review asked
     for changes, at least one of its findings is not overruled, and no
     corrections remain. Otherwise use
     `tl session close --abandoned --note <reason>`;
   - ship the fault and name it in the release notes.

   Always include the revised task among the choices. If he takes out a check,
   tell him which faults nothing will catch any more.
7. Recommend that he overrule a fault in behavior only when you have evidence
   for both of these points:
   - The input cannot occur. List every producer of the input and the version
     of each producer. For each one, give a line of source or a test. If you
     have neither, treat the input as one that can occur, even when you know
     of no producer. When a producer changes, raise the finding again.
   - The failure is visible and can be undone. Run the change with the input,
     and show the error message or the refusal, and how to undo the result.
8. Never recommend that he overrule a fault at a security boundary, a loss
   that cannot be undone, or a check that passes when it should refuse.
9. Before you give him a recommendation to overrule a fault in behavior, have
   an agent that did not work on the session check the recommendation against
   rules 7 and 8. You want to close the session, so you are a poor judge of
   your own recommendation. Ask the owner before you start that agent
   ([Quoting the cost of a review](#quoting-the-cost-of-a-review)).

Rules 7 to 9 are about leaving a fault in the change as if it did not matter.
`tl` also needs `tl overrule` for a finding of the last review that you fixed
or took out by hand, and for a fault that the owner decides to ship. Say in
the note which of these it is. If you overrule a finding as fixed, give
evidence that the fault is gone. Rule 7 does not apply to it.

No script enforces these rules yet, except that `tl correct` refuses a
findings file in which a severity differs from the reviewer's. A script could
refuse a gate review when the agreement of rule 3 is missing, when the agreed
number of reviews is used up, when you have not written the list of operations
for a boundary that has a finding (rule 4), or when a severity in your report
differs from the reviewer's (rule 5). For an overrule, a script could check
that you gave evidence (rule 7) and that an agent checked your recommendation
(rule 9). No script can tell whether a list is complete or the evidence is
good. Rules 1, 2, 6, and 8 need a person's or an agent's judgment.

Tarlatan's coordinator and the coordinator of Skills, the owner's repository
of agent skills, proposed these rules, and the owner agreed on 2026-12-31. On
2027-01-01 an agent compared the rules with the code, and the coordinator
added what it found missing: the definition of each severity (rule 5), the
review of a table alone (rule 1), and the paragraph about `tl overrule`.

### Quoting the cost of a review

Before you ask the owner to approve a review by several agents, multiply
the number of agents by the tokens that one agent used in earlier
reviews. The estimate that the prose review's script prints is too low.
On 2026-12-29 the script counted about 65,000 tokens for each auditor,
and the auditors used 68,000 to 107,000. Give a separate figure for
every other agent you offer in the same message, or say that you have
none.

Before each round, add the tokens used so far to the expected cost of the
round. If the sum passes what the owner approved, ask him, and wait for
his answer before you start the round.

Ask the owner before you start any review agent of your own, however
small. The reviews that `tl` launches in a session he has approved do not
need another OK.

The coordinator proposed the rules of this section and of [Before the first
gate review](#before-the-first-gate-review), and the owner agreed on
2026-12-29, except for the rule about your own agents, which dates from
2026-12-31. In dogfood-56, three reviews
missed 14 statements that the session's changes had made false or
incomplete, and the coordinator used 476,000 tokens for a prose review
for which the owner had approved 387,000.

### Reporting a review to the owner

When you report a review, and when you ask to close a session, give the
reviewer's own count of findings by severity. When you ask to close,
include the findings that you overruled or left to a later session. If
you think that a severity is wrong, say so beside the count, and say why.
The coordinator of dogfood-57 reported "four small gaps" when it asked to
close, although the reviewer had rated one of them major.

### Evidence and later edits

After a correction or any other edit, repeat on the new version every check
that the task or a ruling requires. Evidence from an earlier version
does not count. Watch for these cases:

- The task asks for mutant runs on the final tree, and a correction
  follows the runs. In dogfood-57 the corrector rewrote the test of the
  backlog after the runs, and the coordinator closed the session without
  repeating them.
- An agent compared a document with the code, and you then reworded the
  document. Run the comparison after the last round of the prose review.
  When you ask the owner to approve the prose review, include the cost of
  the comparison.

When the target is tarlatan, start the gate review that `tl next` says is owed
with `evidence.py review`, and the close with `evidence.py close`, instead of
`tl review --waive --attest` and `tl session close --finished --attest`. Both
commands of `evidence.py` read the outputs listed in the evidence file, and
refuse unless the full checks passed on the current tree, and each required
mutant run reports its required lines for that tree. When no gate review is
owed, `review` launches the review at once. Run one command at a time, and
edit nothing while the script runs. The [script's
section](../tools/coordinator/README.md#evidencepy) lists what the script
cannot check.

When the script cannot go on:

- The gate review is owed and the full checks failed on the current tree. If
  the last review succeeded, `tl` refuses `correct`, because the reviewer did
  not ask for changes. If the reviewer asked for changes and the coordinator
  has overruled every finding, `tl` allows `correct` while corrections remain,
  but none of the findings tells the corrector why the full checks failed. In
  both cases, fix the fault by hand, log the edit with `tl change`, and run
  the checks again. If the fault is too large to fix by hand, ask the owner to
  choose between `tl back-up` to an earlier step, and a review that you start
  with `tl` directly.
- GitHub is down, the close is `--without-gate`, or the review needs
  `--client`, `--scope`, or `--reason`. Run `tl` directly, with the owner's
  OK, and record that OK with `tl ruling add`.

Before a round of the prose review, list the statements that a ruling
requires in the text. After you have answered the round's findings, check
that each one is still there. In dogfood-57 the coordinator rewrote a
passage of the README to answer a round's findings, and cut conditions
that a ruling required.

The coordinator proposed the rules of this section and the one before
it, and the owner agreed on 2026-12-31. The rules about `evidence.py`
come from dogfood-58.

## Findings

Check each finding against the code before acting on it. Then:

- pass it to the corrector in the findings file, written as described
  below;
- first record any decision the corrector would otherwise guess, with
  `tl ruling add --text <text>`, so the corrector and every later
  reviewer see it;
- record a result of your own, such as a fault that you reproduced, the same
  way; the next review reads it in its brief. For a hosted check of tarlatan,
  the waiver that `evidence.py record` writes is enough;
- overrule a finding that is wrong or out of scope with `tl overrule
  [<reviewOpId>:]<findingId> --note <reason>`, when the owner agrees;
- when you fix a finding by hand, log the edit with `tl change --by
  coordinator --note <reason> --settles <reviewOpId>:<findingId>
  --evidence <text>` (since dogfood-56; see "Settling a finding" below);
- give an answer to a finding nobody disposed of, such as one a
  correction left out, or one of a superseded or stopped review, with
  `tl overrule <reviewOpId>:<findingId> --note <reason>` (since
  dogfood-55). It runs whenever `ruling add` does. Its
  `FindingOverruledElsewhere` makes the ledger read "overruled", and
  `change --settles` then refuses the finding, but no review passes on
  the overrule. After a back-up to that review, overrule the finding
  again by its id if the close should count it;
- bring a product question to the owner.

`overrule` refuses a qualified id the ledger does not list with
`FindingNotListed`, a review whose findings it cannot read with
`FindingsUnreadable` and the reason, and a second overrule of one
finding with `FindingOverruledAlready`. There is one exception: after a
back-up makes a finding's review the awaited one, `overrule` accepts a
finding overruled elsewhere again, and appends `FindingOverruled`. The
first overrule outside a correction raises the project log to format 6,
which releases before 0.4.0 refuse.

### Settling a finding

`tl change --settles` records that the change you log fixes a finding.
Give `--settles <reviewOpId>:<findingId>` once per finding, always with
the review's id, and one `--evidence` that says how the change fixes
every finding you give. The finding must name a file or a directory, and
the change must include that file or a path under that directory.
Tarlatan refuses a finding that is already overruled. It also refuses
one that names no file, or whose id the ledger lists twice; overrule
such a finding instead. You cannot settle a finding with a change back
to the tree the finding was raised against. The first settlement raises
the project log to format 6.

The ledger lists the finding as "settled" once a usable review has run
on a tree that includes the change. The tree at the end of that review
must be the tree the review was given, and tarlatan must have kept that
end tree. Until then the finding's disposition stays the same, and
`next`, `status`, and `tl account` say that the settlement awaits a
review. While it does, and when the review that raised the finding asked for
changes and you have not corrected its findings yet, you may run `review`
again before the correction, as you may after an overrule. That run
is the between review. After a
review that passed, tarlatan never allows another `review` because of a
settlement alone. No review passes because of a settlement.

Tarlatan can also give the reason a review did not count for an awaiting
settlement. The reason concerns one review: the last usable review on the
current line that tarlatan launched after the change was logged. It is
the first of these that is true:

- the review was given a different tree from the current one: an edit or a
  back-up has changed the tree since that review;
- tarlatan did not keep the tree at the end of the review;
- the tree at the end of the review is not the tree it was given;
- the worktree may differ from the current tree, because an implementation
  or a correction is running, was interrupted, or ended unusable, or
  because a restore is pending.

Tarlatan gives no reason when no usable review on the current line ran
after the change, when the log does not say which tree the review was
given, or when none of the four is true. The text then says only that the
settlement awaits a review. `tl next` and `tl account` print the reason in
their text, after "awaits a review", and `tl account` prints it after
"awaiting a review" too. For the first three reasons the text gives the
review's id. `tl status` prints only JSON. There, and in the JSON of `tl
next` and `tl account`, the reason is the key `notCounted`, which has the
review's id and is absent when there is no reason. A later edit that makes
a new tree means that the settlement awaits a review again. If a back-up
or an edit returns to a tree without the change, the settlement has
lapsed.

- Settle a finding before the gate review. After a gate review that
  passes, tarlatan refuses another review with `NoReviewOwed`, so a
  later settlement stays unreviewed.
- A review does not count for a settlement if tarlatan did not keep the
  tree at the review's end, or if that tree differs from the one the
  review was given. If that review was the gate review, the settlement
  stays unreviewed too, although the text still says that the settlement
  awaits a review. The reason that follows has the gate review's id when
  the gate review is the last usable review after the change.
  `status` lists an end tree that was not kept.
- You can overrule the finding instead, as long as the session is open,
  no attempt is unfinished, no restore is pending and tarlatan can read
  the review's findings. A back-up is often possible, but tarlatan can
  refuse it, or can restore a tree without the change.
- Overrule or back up before the session closes. After the close,
  nothing can change the settlement.

A correction follows a review that asked for changes, or one whose
reviewer stopped early and reported findings. After a review with no
findings, tarlatan refuses `correct`; if you or the owner still want a change
the review did not ask for, put it in a ruling and let the
next review raise it. Corrections are limited per session;
`tl rounds grant <n> --note <reason>` adds more, and `session close
--unconverged` ends a session that will not converge.

### Testing a finding and its correction

When a reviewer says that the tests would miss a fault, plant that fault in
a copy of the tree and run the tests before you accept the finding. If a
test fails on an assertion, the tests do not miss the fault. If a fault
survives, tell the owner that it did, and why. Do not report another fault
in its place.

Before you call a correction complete, go through its findings and
rulings point by point. For each point, name the evidence that it is
done, such as a line of the diff or a test that fails without the
correction. The corrector's handoff and a passing CI run are not enough.

When you tell a corrector to change a statement wherever it occurs, name
the cases in which the statement is still true.

After you reword a technical document, have an agent compare the new
version with the code. If you change its meaning again after the
comparison, have the changed sentences compared too.

The coordinator proposed these rules, and the owner agreed on
2026-12-29. In dogfood-56 the coordinator reported a finding as fixed
when only part of it was, and told a corrector to change a statement
everywhere, which made three comments false. The coordinator also
introduced six false statements while rewording documents.

### Recurring causes

When one cause produces its third finding, the coordinator must propose a
root-cause task for [the backlog](backlog.md) instead of deferring the
instance again. The coordinator proposed this rule, and the owner agreed
on 2026-12-25. The owner decides whether to admit the task, as with any
item; at the cap, he chooses what it displaces. Count occurrences of the
cause: an occurrence is a finding a review records, whatever its
severity, counted across the target's sessions. Reviews repeating the
same unfixed instance within one session count it once, and deferrals do
not count.

Use this count only to decide when to propose a task. Within a session, do not
wait for the third finding: at the first finding on a boundary, list and try
every operation there, as rule 4 of [When gate reviews keep finding
faults](#when-gate-reviews-keep-finding-faults) says.

### When you repeat a mistake

If you make a mistake that the owner, a retrospective, or a [second
reader](#the-second-reader) has reported before, do not answer it with another
written rule. A written rule may not stop the mistake: since 2026-12-29,
[Testing a finding and its correction](#testing-a-finding-and-its-correction)
has required an agent to compare changed sentences with the code, and the
coordinator skipped that comparison in dogfood-57, and in dogfood-58
remembered it only after the close. Propose a script or a test that stops the
mistake, and add the proposal to [the backlog](backlog.md) if the owner
agrees. If no script or test can stop the mistake, tell the owner why. The
coordinator proposed the rule about repeated mistakes, and the owner agreed on
2027-01-01.

### Stating how something behaves

Before you tell the owner how tarlatan or the target behaves today, or write
it into a ruling, read the code that decides that behavior in the case you
mean, or run it. The same goes for an explanation you give beside a question
or after an answer. Cite the file and line, or the run. A comment in the
source is not enough. The coordinator proposed this rule, and the owner
agreed on 2026-12-28. In dogfood-56 the coordinator had described the review
schedule wrongly while recommending a ruling, and then in the ruling itself.
The owner had to confirm the ruling again once the description was corrected.

### Naming the source of a rule

Credit a rule to the owner alone, as "(owner, <date>)", only beside his
own words in quotation marks. If you proposed the rule and he agreed, say
that instead. A reader can then tell what he asked for from what he
accepted, and knows which rules to raise with him again. Rules written
before 2026-12-28 may not follow this.

### Writing the findings file

Since dogfood-40a, `correct --findings <file>` takes only a file in the
draft's shape, and refuses any other before it launches. Start from a
copy of `<session>.findings-draft.md`, or of the kept file after a
stopped review, and edit it:

- keep the line `# Findings` first; only blank lines may come before it;
- keep one section per finding the correction must answer, under the
  heading the draft gives it, `## <reviewOpId>:<findingId> (<severity>)`,
  unchanged. Delete a finding's whole section to leave it out;
- edit a section's body freely: the `File:` line, the summary, your own
  instructions for that finding;
- put anything else (what to fix first, what not to touch) in one section
  headed exactly `## Owner's notes`, first or last, never between two
  sections.

Tarlatan compares each heading with the headings the draft renders for
the review being corrected, so a heading with another severity, another
review's id or an id of your own, such as `coordinator:C1`, matches
nothing. After a stopped review the headings come from what its handoff
reported, never from the kept file, so a finding added to the kept file
is refused too. Each finding may have one section, and the file needs at
least one. Any other line that begins `## `, text before `# Findings` or
between it and the first heading, a second notes section and a notes
section between two sections are refused, and so is a line that holds a
carriage return anywhere, at its end or inside it: save the file with LF
line endings and no CR. So is a heading that two
findings of the review render alike, since it cannot say which one it
answers. The refusal is `FindingsFileMalformed`, whose `reason` names the
first such line, as `line <n>: ...`. Nothing is launched or recorded, and
an armed waiver expires, as for a missing file. The corrector's brief
shows the file as you wrote it, notes included.

## Edits between steps

The worktree is the session's record. After an edit the agents did not
make, by the owner or the coordinator, tarlatan refuses the next launch
as `Drift` until the edit is logged:

```sh
tl change --by owner|coordinator --note <why>
```

The change and its patch then appear in the next review's and
correction's briefs. To return to an earlier point, use `tl back-up`
rather than editing files by hand.

When the edit fixes findings, add `--settles <reviewOpId>:<findingId>`
for each, and `--evidence <how>` once (see "Settling a finding"). In
later briefs, tarlatan lists each settlement under the change, with the
finding and your evidence, and asks the reviewer to check the fix.
Tarlatan does not detect an edit that undoes the fix, in part or in
full. If such an edit makes a new tree, the settlement needs another
review, whose reviewer judges the new tree.

## Refusals a coordinator meets

| Refusal | Meaning | What to do |
|---|---|---|
| `QuotaHeld` | the pacing policy holds the client's window | launch again with `--waive` when the owner allows it |
| `LockHeld` | another command holds the project lock, usually a running launch | wait for it; `ruling add` fails the same way during a launch |
| `Drift` | the worktree differs from the session's tree | log the edit with `tl change`, or undo it |
| `NoDeparture` | `--client`, `--scope` or `--reason` restate the schedule | launch without them |
| `CheckRequired` | a review needs a check or waiver on this tree | `tl check`, or `tl check waive --note` |
| `GateReviewOwed` | `close --finished` needs a gate review that stands | run the review `tl next` names, or close `--without-gate --note` with the owner's agreement |
| `PinMismatch` | the installed client is not the pinned version | restore the pinned binary; never edit the pin to match |

## When a launch fails

If an implementer or corrector reports `Work incomplete: <reason>` in its
final handoff, a clean run is recorded `Unclassified` unless it changed a
protected path. Read the handoff for the reason and the work completed.
An editor that finished its edits but could not run a check or a test
says so in the handoff and does not write the marker. Review and
correction are refused after an unusable edit. Use `tl next` to see the
available recovery commands, including `back-up` to restore an earlier
point or `session close --abandoned`.

## When a launch does not return

A launch waits until the client's output closes, which can be later
than the client's exit when a process it started still has its
output open. Tarlatan never signals a client. Interrupt tarlatan, read `tl
status`, and once the client's processes have stopped, record that with
`tl step-ended <opId> --grant <grantId>`; then close the session
`--interrupted` (see how a coordinator waits in
[how it works](how-it-works.md)).

## Closing

`tl session close --finished --attest` needs the owner's decision, and so
does every tag, every release, and every push except those the owner's
standing authorization of 2026-12-25 covers ([The loop](#the-loop)).

Ask for a push in the last paragraph of a message, and name the branch.
If the owner writes "Approved" to a message that asked nothing, he has
not approved a push: ask him, and push after he answers. The coordinator
proposed this rule after pushing a release on such an "Approved", and the
owner agreed on 2026-12-28.

Apply the session's work to the target's branch, and stage named files,
never a directory. You make local commits as part of recorded work,
without a separate OK. Then land by the numbered list under
[Accounting for the diff](#accounting-for-the-diff); for tarlatan, the
checks there take the CI route of [The loop](#the-loop), including its
local fallback.

## Accounting for the diff

After the session closes, land the slice in this order:

1. Merge the slice with the landing branch without committing, and run
   the target's full checks on the merged tree. For tarlatan, give
   `ci-check.sh` the tree id that `git merge-tree --write-tree` prints.
   Put the run's URL in the session record at the end of the task file.
   If a check failed, or did not run, do not commit until the owner says
   that you may; record that OK beside the URL.
2. Look back at the session with the `retrospective` skill, where it is
   installed. Then commit the checked tree locally on the landing branch.
   Before you push, have a second reader check the work, as [The second
   reader](#the-second-reader) says.
3. Run the account against that commit. Give the session's id
   explicitly, and the commit's full id (`git rev-parse <branch>` prints
   it):

   ```sh
   tl account --session <id> --to <that commit's full id>
   ```

4. Put the account's output in its own file beside the task file, and
   name that file in the session record.
5. Push, with the owner's OK.

Tarlatan's `AGENTS.md` requires the checks to pass before the commit.
The coordinator proposed the order of steps 1 and 2, and the owner
agreed on 2026-12-29.

An account that exits nonzero blocks the push until the owner says it
may go ahead; record that OK in the session record, beside the account
file's name.

The account walks the session's kept trees in log order and prints, for
every path, each step that changed it, with a self-check that the rows
compose to the session's diff. It says what justified each step: the
task for the implementer; for a correction, the findings copy its
approval names, found by its bytes in the state directory, with each
finding answered or left out and the owner's notes; for a logged change,
its note, the findings named in the note and those the change settles,
with the evidence. A row nothing justifies reads "no justification
recorded". With `--to` it compares the landed commit's own diff, from
its first parent, with the session's diff and marks each path the commit
changed that the session did not, or changed otherwise, as "landed, not
in the session"; other commits on the branch are not counted. It reads
the log, the state directory's findings copies and review handoffs, and
git objects only: it takes no lock and writes nothing, so it also runs
while a launch holds the lock. Without `--session` it accounts for the
open session, or else the one closed last; `--json` prints the same
account as JSON.

A completed back-up accepted by the session's line has its own row, even
when it restores the same tree. It shows the target, the owner's note,
the keep-count decision and both log positions. The superseded steps
keep their rows, and the self-check includes the restore.

The account ends with a section "Findings" (since 0.3.17): every finding
of every review that left a report in the session, task reviews aside, in
log order, each once, with its severity, its path and one disposition.
"Overruled" gives the ruling and note of the last overrule, during the
correction or outside it (since dogfood-55). "Answered, reviewed" means a usable
correction on the current line has a section for the finding in its
copy, and a usable review after it on that line saw the answer; the
correction and the first such review are named. "Answered, not reviewed"
means no such review came after the correction. "Not attributable" means
a usable correction on the current line followed the review, but its
copy is missing or free-form, so the log cannot say which findings it
answered. "Superseded" means a back-up or a retry left the review off
the current line, and "open" means none of these. The section covers the whole
session, also past a retry where the walk stops. A review whose findings
cannot be read, its handoff missing or changed, or its findings block
absent or broken where the findings must come from it, gives one
"findings unreadable" row with the reason. The closing line counts each
disposition, and the unreadable reviews on their own, since the list may
then not be complete.

It exits 0 only when the self-check passed, every link was read, every
correction's copy was found and read, every review's findings were read
(since 0.3.17), and, when `--to` is supplied, the landing was compared.
Exit 3 means the account is incomplete or inconsistent: it still prints
in full. The row that says why may be `unsupported: <what>, at
<position>` where the walk stopped (a retry, an unpaired, incomplete,
unverified or refused back-up, a step the owner
ended, a running attempt, a tree git no longer has, among others), the
paths the self-check found inconsistent, a findings copy missing, a
stopped review's handoff unreadable, a review whose findings are
unreadable, a candidate file that could not be read, or a landing not
compared. `--to` takes only a full commit id, 40
or 64 lowercase hexadecimal digits. Anything else is refused, exit 1,
before git is asked: a branch, `HEAD`, `@{upstream}`, `:/text`, or an
abbreviated id. The account reads only the repository's common
directory, and some revisions resolve differently in each worktree. An
id that names no commit is refused the same way. A finished close
deletes the session's kept refs, and a
later `git gc` can prune their trees, so run the account soon after the
close.

### The second reader

The second reader is an agent that did not work on the session. The
`retrospective` skill says how to brief it. Ask the reader to look first for
mistakes that the coordinator made in earlier sessions. Many are described on
this page, beside the rules that came from them. Add any others that the
session records describe to the reader's brief. For each one, the reader says
whether the coordinator made it again, and cites the step that shows it. The
reader then reports any other failure it sees.

Three second readers measured on 2026-12-29 and 2026-12-31 used 260,000,
328,000, and 374,000 tokens. On 2027-01-01 the coordinator proposed that the
second reader look for known mistakes first and use fewer tokens, and the
owner agreed. Nobody has yet proposed what to leave out so that the reader
uses fewer. Until the owner has decided that, include a proposal each time you
ask him whether you may start a second reader.

## Traps

- Each launch needs the target's dependencies in the supervisor
  worktree (for a Bun project, `node_modules` copied in), refreshed when
  the lockfile changes.
- The pinned Claude must be the one on `PATH`. An updater that replaces
  it makes the next launch refuse `PinMismatch`.
- Tarlatan runs each check command with the owner's environment, less
  any `GIT_*` variable. GitHub Actions sets `CI=true` and a local shell
  does not, and some tools read that variable: under `CI=true`,
  typescript-eslint infers single-run mode. If the target's CI sets
  `CI`, start each check command's argv with `env`, as in
  `["env", "CI=true", "bun", "run", "check"]`, so that `tl check` runs
  the commands as CI does. On 2026-12-20 the Skills target's lint audit
  crashed under `CI=true` in the target's first CI run; no local check
  or review had shown the crash.
- Never run `codex` directly against `<stateDir>/codex-home`: it plants
  files there, and the next Codex launch refuses `CodexHomeRefused`.
- A check that ended in an error counts as not run, and so does a search
  that failed. Fix it and run it again before you report a result, in the
  log as well as to the owner. Say what you did: "I searched for these
  words" is a smaller claim than "I compared the documents". When you
  edit a check after it fails, say so beside the pass. The coordinator
  proposed this rule after breaking it, and the owner agreed on
  2026-12-28.
- Put steps that depend on each other in one script file that stops at the
  first failure. In Claude Code, `set -e` typed into a shell call has no
  effect, because the program runs the call inside an `&&` list. Never use
  a timer to order two steps, and never record a check in the same step
  that launches a review. In dogfood-57 the coordinator typed `set -e`,
  recorded a failed check as passed, and launched a review six seconds
  later. The coordinator proposed the rules of this item, and the owner
  agreed on 2026-12-31.
- A subagent or script that runs git for you should name the repository
  on every call (`git -C <absolute path>`), so that no git command runs
  in the wrong repository.
