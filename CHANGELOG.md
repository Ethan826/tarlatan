# Changelog

Tarlatan follows semantic versioning, 0.x for now. The rules, and what
counts as a breaking change, are in
[Versioning](docs/releasing.md#versioning).
Each entry lists changes to on-disk formats, the CLI, the configuration
and behavior.

## Unreleased

`tl overrule` takes any finding of the open session's ledger
(dogfood-55), and `tl change --settles` records a hand edit as the fix of
a finding (dogfood-56). The project log's format becomes 6, so the next
release is 0.4.0.

- The project log's format becomes 6, with two new events.
  `FindingOverruledElsewhere` records an overrule of a finding outside
  its review's correction, with the fields of `FindingOverruled`.
  `FindingSettled` records that a logged change fixes a finding, with the
  fields `sessionId`, `reviewOpId`, `findingId`, `changeOpId`, `evidence`
  and `summary`, a copy of the finding's summary. This release reads and
  writes a log at 1 to 5 as before. The first event of either kind raises
  the log to 6 in the append that records it. A `change` without
  `--settles` still raises a log below 5 to 5 and no further. Release
  0.3.18 and every earlier one refuse a log at 6 with `StoreVersionNewer`
  and leave its bytes as they were. No existing event gains a field.
- `overrule <reviewOpId>:<findingId> --note <reason>` accepts a finding
  from any review in the open session, provided the review left a
  report. The finding may be one that a correction left out, one from a
  superseded or a stopped review, or one from a review recorded before
  `FindingsRecorded` existed. The command runs in any state in which
  `ruling add` runs. When you overrule a finding that the awaited review
  recorded, by a bare or a qualified id, the command still appends
  `FindingOverruled`. For any other finding it appends `RulingAdded` and
  `FindingOverruledElsewhere` in one batch, with the ruling's text as
  before. It prints the overrule event it appended.
- After `FindingOverruledElsewhere`, the finding ledger, `tl account`'s
  justification lines and the rulings in a since-last brief show the
  finding as overruled. `change --settles` then refuses the finding. A
  review still passes only on `FindingOverruled`. If a back-up makes the
  finding's review the awaited one, `overrule` accepts the finding again
  and appends `FindingOverruled`.
- Refusals: `ReviewNotAwaited` is removed. A qualified id of a review the
  ledger does not list, or a finding it does not list, is refused with
  `FindingNotListed`, which gives the review and the finding. A review
  whose findings the ledger cannot read is refused with
  `FindingsUnreadable` and the ledger's reason. A second overrule of a
  finding outside a correction is refused with
  `FindingOverruledAlready`. Outside a correction, a bare id is refused
  with `WrongState`, as before.
- `tl next`'s `overrule` line, with no correction awaited, offers the
  ledger's first open or superseded finding whose id may be offered as
  an argument, or the placeholder when there is none. When the id of
  another review's finding may not be offered, its line now says so in
  the words the awaited review's lines use: "id has unprintable
  characters; no argument offered". A settled finding is neither open
  nor superseded, so `next` never offers one there.
- `tl change` takes `--settles <reviewOpId>:<findingId>`, once for each
  finding, and one `--evidence <text>` for all of them. It appends
  `SnapshotKept`, `ChangeRecorded`, then one `FindingSettled` per
  finding in the order given, and prints the ids under a new key,
  `settled`. A bare or malformed id, an id given twice, `--settles`
  without `--evidence`, and `--evidence` without `--settles` are usage
  errors. You can settle a finding if the open session's ledger lists it
  once, it is not overruled, and it names a file that the change
  includes. If the finding names a directory, the change must include a
  path under it. Deleting a file or changing its mode counts.
- New refusals: `FindingNamesNoFile`, `FindingListedTwice`,
  `ChangeMissesFinding`, which gives the path the finding names, and
  `ChangeRestoresRaised`, for a change back to the tree the finding was
  raised against. The command also refuses with `FindingsUnreadable`,
  `FindingNotListed` and `FindingOverruledAlready`, as `overrule` does.
  When it refuses one finding, it appends nothing and leaves no ref or
  patch file.
- A settlement is in force while a usable review on the current line
  covers its change. Tarlatan must have launched that review on the
  current tree, which must include the change, and must have kept the
  same tree when the review ended. The ledger then lists the finding as
  "settled", after "overruled" and before "answered, reviewed". Until
  then the finding has its other disposition, and `status`, `next` and
  `tl account` add that the settlement awaits a review
  (`awaitingSettlement` in the JSON, absent when there is none). After a
  back-up or a later edit to a tree without the change, the settlement
  has lapsed, and the ledger does not list it. While an edit runs, after
  one that ended unusable, and while a restore is held, no settlement is
  in force.
- After a review that asked for changes, and before its correction,
  `review` may also run again when a settlement of one of that review's
  findings awaits a review. The schedule gives the between review. A
  settlement never makes a review pass or allows `close --finished`.
- In the brief of a review or a correction, tarlatan lists each
  settlement under its change, with the finding's id and summary and
  then the evidence. It leaves out a settlement if the tree does not
  include the change or the finding is overruled. In a review's brief it
  asks the reviewer to check the fix. Tarlatan never shortens a
  settlement, and refuses a brief that is still too long with
  `BriefTooLarge`.
- `tl account` lists every settlement of a finding, with its state, on
  the finding's justification line. On a change's row it lists the
  findings the change settles.
- Tarlatan can give the reason a review did not count for an awaiting
  settlement (dogfood-57). The reason concerns the last usable review on
  the current line that ran after the change was logged. It is the first
  of these that is true:
  - the review was given a different tree from the current one;
  - tarlatan did not keep the tree at the end of the review;
  - the tree at the end of the review is not the tree it was given;
  - the worktree may differ from the current tree, because an
    implementation or a correction is running, was interrupted, or ended
    unusable, or because a restore is pending.

  Tarlatan gives no reason when no usable review on the current line ran
  after the change, when the log does not say which tree the review was
  given, or when none of the four is true. `next` and `tl account` print
  the reason in their text, after "awaits a review", and `tl account`
  prints it after "awaiting a review" too. The text gives the review's id
  for the first three reasons. In the JSON of `status`, `next`, and `tl
  account` the reason is the key `notCounted` of `SettlementAwaiting` and
  of the ledger's `awaitingSettlement`. Its value is a tagged value with
  the review's id: `ReviewGivenOtherTree`, `ReviewEndNotKept`,
  `ReviewEndMoved`, or `WorktreeUntrusted`. When there is no reason, the
  key is absent and the output is as before. The rules that allow or
  refuse a command do not change, and the log stays at format 6.
- Tarlatan runs on `effect` and `@effect/vitest` 4.2.3, up from 4.2.1
  (dogfood-58). In 4.2.1 a concurrent `Effect.forEach` with a limit lower
  than the number of items can run one item twice. No code in `src/` sets
  such a limit. Three calls of `Effect.catchTag` and `Effect.catchTags`
  now use the form with `pipe`, in which the type checker reports an
  unhandled error (Effect's issue 12620). Behavior does not change.
- `bun run check` type-checks with TypeScript 7.1.2, installed as
  `@typescript/native` and started by its path. TypeScript 6.0.3 stays
  installed, because ESLint, TypeDoc, and the tests load the compiler as a
  library.
- `tools/coordinator/evidence.py` records a run of GitHub's full checks as a
  waiver whose note states the result (dogfood-58). It also refuses to start
  the gate review that `tl next` says is owed, or a finished close, unless the
  full checks passed on the session's current tree and each required mutant
  run reports its required lines for that tree. `tl` itself does not change.

## 0.3.18 (2026-12-27)

A patch, and train 2. The project log, the ledger, the target binding,
the configuration, the state files and the CLI's commands and flags are
unchanged; the log stays at format 5. `tl status` and `tl next` say what
became of every finding of the open session (dogfood-54). A release no
longer waits for a Friday (`docs/releasing.md`).

- `tl status` gains one field, `findingLedger`, last in its JSON: the
  open session's finding ledger, the entries `tl account` shows in its
  section "Findings", built by the same function from the same reads,
  and each findings copy or state directory its scan could not read,
  with the path and the reason. With no session open it is empty. No
  existing field changes, moves or goes.
- `tl next --json` gains the same field, last in `NextSummary`. A report
  saved without it still decodes, with the field empty.
- In `tl next`'s text, the word after each finding of the awaited review
  is its disposition in the ledger, in the account's words, in place of
  `open` or `overruled`: `answered, not reviewed` after a correction
  answered it, for example. Every finding of the awaited review keeps its
  line. After them come the other reviews' findings whose disposition is
  `answered, not reviewed`, `not attributable`, `superseded` or `open`,
  then a line
  `could not read <path>: <reason>` for each problem, then `finding
  ledger:` with the count of every disposition. With no finding the
  text is as before. The JSON keeps the awaited findings' `overruled`.
- No command rule reads the ledger, so what `tl next` allows or refuses
  stays as before, and so do the other fields and the exit codes. The
  ledger is read without the lock, and nothing is written. The state
  directory is listed only when a correction followed a review
  with findings. Each handoff the ledger needs is read once, without
  blocking or following a link, and the integrity lists and the
  stopped-review reading judge those same bytes. When that read fails,
  they judge the same failure, and nothing reads the handoff again. A
  handoff that is a link keeps today's fields and gives the ledger an
  unreadable entry.

Train 2 closed on 2026-12-28:

- Switched to 0.3.18 (from 0.3.17): durable-effect, Fourth Out, Hodos,
  Skills and Waxwing.
- Postponed, because a session was open: Heald and Pinnule, both on
  0.3.17. Pinnule switched later the same day, after its session closed.
- Decision docket: the coordinator presented it late, after writing the
  closing commit.
  The owner ruled that a Queue item expires four weeks after it entered,
  and no longer after two trains; that GitHub issues #1, #4 and #8 be
  closed if they had shipped, as they had; and that a command that
  summarizes a session go to Someday.
- Backlog rows expired: none. Backlog rows shipped: none.

## 0.3.17 (2026-12-26)

A patch, and train 1. The project log, the ledger, the target binding,
the configuration, the state files and the CLI's commands and flags are
unchanged. Claude's implement and correct briefs and a Codex editing
launch's environment and profile change (dogfood-52), and `tl account`
prints one more section (dogfood-53). The release also ships the
documents of the owner's reform of 2026-12-25: `docs/backlog.md` is the
plan of record, `docs/releasing.md` gives the versioning rules and the
release train, `docs/coordinating.md` documents the practice sessions
follow, `tools/coordinator/` versions the hosted-check script, the
roadmap is archived, and the triage docket of 2026-12-25 is ruled.

- Dogfood-53 ends `tl account` with a section "Findings", in its text
  and as the key `findings` of `--json`: every finding of every review of
  the session that left a report, once each, in log order and in the
  reviewer's order, by qualified id, with its recorded severity and path
  and one disposition. A finding is overruled; answered by a usable
  correction on the current line, and reviewed when a usable review
  stands after it on that line, which is cited; not attributable when
  such a correction's copy is missing or free-form; superseded when its
  review is off the current line; or open. A review from before
  `FindingsRecorded` gives the findings of its handoff's last json block,
  the rule it was judged by, and a stopped review whose handoff holds the
  `Review incomplete:` marker those of its one block, each read at the
  recorded digest. Only the session's own events count: an event of
  another session that names one of its reviews is left out. A review
  whose findings cannot be read gives one "findings unreadable" row
  with the reason, and the
  account exits 3. The section ends with a count of each disposition.
  Everything the account printed before is unchanged, in text and in
  JSON; nothing in it decides a command. The log stays at format 5.
- Dogfood-52 sets `TMPPREFIX` to `<tmp>/zsh` for a Codex implement or
  correct, where `<tmp>` is the launch's temporary directory, both in
  the launch's environment and in the profile's
  `[shell_environment_policy.set]`, after `TEMP`. zsh writes a
  here-document under `TMPPREFIX`, `/tmp/zsh` by default, and ignores
  `TMPDIR`; the sandbox refuses `/tmp`, so a zsh here-document failed
  for a Codex editor. Codex review launches have set it since
  dogfood-33. Claude's launches and the reviews are unchanged.
- Dogfood-52 adds one sentence to the "Denials" section of Claude's
  implement and correct briefs: run each command from the working
  directory itself, never from a directory inside it, since the shell
  leaves a scratch directory (`.claude/.cc-writes/`) where it stands,
  and a check can fail on it. It is advice: tarlatan does not detect or
  remove the directory. The longer text counts toward the existing brief
  limits. Codex's briefs and every review brief are unchanged.

Train 1 closed on 2026-12-26:

- Switched to 0.3.17: Heald (from 0.3.15), and Pinnule, durable-effect
  and Waxwing (from 0.3.16).
- Postponed, because a session was open: Fourth Out and Skills, both on
  0.3.16. Both switched later the same day, after their sessions closed.
- Hodos, left out of the first round of switches, also switched that day
  (from 0.3.16).
- Backlog rows expired: none. Backlog rows shipped: none.

## 0.3.16 (2026-12-25)

A patch: the project log, the ledger, the target binding, the
configuration, the state files and the CLI are unchanged. The implement
and correct briefs change for both clients (dogfood-51).

- Dogfood-51 adds to the implement and correct briefs, for both clients,
  that a check or test the editor may not run, or that the sandbox keeps
  from working, does not by itself call for `Work incomplete:`; the
  editor finishes the rest and lists what it did not run. The paragraph
  is 276 bytes longer and counts toward the existing brief limits. A
  handoff with the marker is judged as before. Five of tarlatan's own
  tests now read git's environment whole when a value holds a newline.
- Dogfood-50 gives every git command tarlatan's own temporary directory
  as `TMPDIR`, when that directory is an absolute path. Nothing else is
  added to git's environment. On macOS, `/usr/bin/git` without `TMPDIR`
  took 2 to 6 seconds a call in Codex's sandbox, against 0.02 with it.
  This speeds up tarlatan's own tests there. Other targets' tests do not
  use this git runner, so they are unaffected.
- Dogfood-49 changes tarlatan's own code and lint, with no intended
  change to what it prints or records. `src/` has no recursive
  functions, and lint now refuses recursion, bare empty strings and
  arrays, bare fold seeds and joining strings with `+`. The development
  toolchain moves to ESLint 10 and TypeScript 6; the runtime
  dependencies are unchanged.
- The README says which environment `tl check` gives its commands, and
  how to run one as CI does.

## 0.3.15 (2026-12-20)

A patch: the project log, the ledger, the target binding, the
configuration and the state files are unchanged. Both task-review
briefs gain the "Paths to check" section.

- Dogfood-47 adds "Paths to check" to both task-review briefs, listing
  cited paths outside the worktree and paths with a protected name from
  the task and its rulings in force. The reviewer judges each entry.
  The section counts toward the existing brief byte limit.

## 0.3.14 (2026-12-20)

A patch: the project log, the ledger, the target binding, the
configuration and the state files are unchanged. `tl account --json`
gains the row kind `row-back-up`; the editing briefs gain the
`Work incomplete:` paragraph and, without test commands, lose the
`tl-test` rule.

- Dogfood-46 lets `tl account` follow completed back-ups accepted by the
  session's line. The new `--json` row kind is `row-back-up`, with
  the target, note, keep-count decision and request and completion
  positions. Superseded steps remain in the account and the self-check
  includes the restore. Unpaired, failed and refused restores still stop
  the walk.

- Dogfood-45 adds the `Work incomplete: <reason>` marker to implement and
  correct handoffs. A clean stopped edit is `Unclassified` and cannot be
  reviewed. Client outcomes and protected-path violations take precedence,
  and clean editing attempts still report deletions. The log format is
  unchanged.

- Dogfood-43b fixes Codex implement and correct briefs when no test
  commands are configured. Their Denials section tells the editor to run
  tests only through the configured check commands, so a check command
  that runs tests is consistent with the brief. With test commands
  configured, the brief keeps the existing `tl-test` rule.

## 0.3.13 (2026-12-19)

Dogfood-42 adds Claude task reviews. Choose the client with
`tl task review --client claude|codex` or `taskReview.client` in the
configuration. Claude uses its read-only session review profile, and both
clients satisfy the task-review requirement. Status and session-open
output name the reviewer. The persisted event schemas and log format
requirements are unchanged.

Issue 9: the running release, read-only (owner, 2026-12-14). A
patch: the project log, the ledger, the target binding, the
configuration and the state files are unchanged; it adds one CLI flag
and one additive key in `tl status`'s JSON.

- `tl --version` prints the running checkout's release, development commit
  and dirty marker, or the reason its identity could not be verified.
  It works without a configuration. `tl status` includes the same
  identity and its fields under `tarlatan` in the JSON output.

## 0.3.12 (2026-12-14)

Dogfood-40b2: `tl account`, what justified each step (owner, 2026-12-12
to 14). A patch: the project log, the ledger, the target binding, the
state files' formats and the configuration are unchanged; `tl account`
gains a flag and reads the state directory's findings copies.

- The account says what justified each row. The implementer shows the
  task's path and recorded digest, and the paths present at open as
  prior work. A correction shows the findings copy its approval's digest
  names. The copy is found by its bytes among the regular files in the
  state directory whose names hold `findings` and end `.md`, never by a
  file's name, so copies under the older names are found. A copy that
  keeps the findings file contract shows each finding answered and each
  left out, by qualified id and recorded severity, with the path the
  recorded `file` names and any edited `File:` line beside it, and the
  owner's notes verbatim. An answered finding reads "answered by
  correction N; not overruled; no settlement recorded", or shows its
  overrule and ruling, never "open". Each path the correction changed
  lists the answered findings naming it. Any other copy is printed whole
  as free-form. After a stopped review the findings come from its
  handoff at the recorded digest. A logged change shows its note and the
  findings it names, beside those findings. A note names a finding only
  by a token, split on white space, equal to its qualified id, with no
  punctuation stripped, so `op:F2.` names `op:F2.` and never `op:F2`.
  Any other row reads "no justification recorded".
- New flag `--to <commit id>`: the landed commit's own diff, from its
  first parent, is compared with the session's diff path by path, by
  mode and object id, and each path the commit changed that the session
  did not, or left otherwise, is "landed, not in the session". `--to`
  takes only a full commit id, 40 or 64 lowercase hexadecimal digits.
  Anything else is refused with `LandingRefused`, exit 1, before git is
  asked: a branch, `HEAD`, `@{upstream}`, `:/text`, an abbreviated or
  uppercase id, or any other revision syntax. Some of these resolve
  differently in each worktree. An id that git does not find to be a
  commit, such as a tree's or a tag's, is refused the same way. Pass the
  slice's commit id.
- Exit 3 now also covers a findings copy missing, a stopped review's
  handoff unreadable, a candidate copy or the state directory that could
  not be read, and a landing not compared. A free-form copy does not
  make the account incomplete.
- The walk stops at a change's kept tree that is not followed by its own
  record (`unsupported: change's tree kept with no change recorded`),
  and at one whose record's `to` is another tree. A second record of one
  kept tree, or a record with no kept tree of its own, stops it at that
  record (`unsupported: change's tree not kept`). A change row's note
  is its own record's.
- `docs/coordinating.md`: commit the slice locally, run `tl account
  --session <id> --to <that commit's id>`, put its output in the slice's
  record, then push; an account that exits nonzero blocks the push until
  the owner's OK, recorded there.

Dogfood-40b1: `tl account`, the walk (owner, 2026-12-12 and 13). A patch:
the project log, the ledger, the target binding and the state files'
formats and the configuration are unchanged; the CLI gains a command.

- New command `tl account [--session <id>] [--json]`, read-only. It
  accounts for the session named, or else the open session, or else the
  one closed last, and walks one chain of its kept trees in log order:
  present at open, the implementer, each correction, a review that
  changed the tree, each logged change whose recorded `from` is the
  chain's tree, and a row between steps, unlogged, where a link's start
  is not the chain's tree; a change of the exclude rules is a row too.
  For every path it lists each row that changed it, and it checks that
  the rows compose to the base-to-final diff by object id and mode.
- It fails closed: a retry or back-up, a step the owner ended, a running
  attempt, a start or end tree not kept, a change recorded from another
  tree, a missing tree, a failed or undecodable git read (a raw header
  that breaks its status's grammar among them), a path that is not
  UTF-8 and a changed gitlink each stop the walk with a row naming it.
  No git command runs after a read that stopped it, and git's private
  HOME is judged only when a link needs git: an unusable one is a failed
  read of the first link, the account still printed. A running attempt
  keeps only the rows before its intent.
- Markdown writes each path as a code span, a changed gitlink's path in
  its stop among them; JSON always holds
  `finalTree`, `"unknown"` when the walk stopped.
- Exit status: 0 for a complete account, 3 (new) for one printed in full
  that is incomplete or inconsistent. The refusals `SessionUnknown` and
  `NoSessionToAccount` exit 1 with stdout empty.
- It takes no lock, opens no ledger, reads no worktree and writes no
  file, object or ref; SQLite's `-shm` file may change, as for `status`.
  Its git reads run with lazy fetching and replacement refs off, so a
  partial clone gains no pack and a recorded tree reads as recorded.
- `docs/coordinating.md`: the landing coordinator runs `tl account
  --session <id>` after the session closes and before the slice lands,
  and puts its output in the slice's record; landing with an incomplete
  account needs the owner's OK, recorded there.

## 0.3.11 (2026-12-13)

Dogfood-40a: a findings file the log can read (owner, 2026-12-13). A
patch: the project log, the ledger, the target binding, the state files'
formats, the CLI and the configuration are unchanged.

- Behavior change, which every coordinator meets: `correct --findings
  <file>` takes only a file in the findings draft's shape and refuses any
  other before launch with the new refusal `FindingsFileMalformed`
  (`path`, `line`, and a `reason` that names the first violation in file
  order as `line <n>: ...`). The file is `# Findings`, with only blank
  lines before it; then one section per finding the correction answers,
  under the heading line the draft renders for it,
  `## <reviewOpId>:<findingId> (<severity>)`, compared byte for byte with
  the findings the corrected review recorded, or after a stopped review
  with those its handoff reported at its recorded digest, never the kept
  file's; and at most one `## Owner's notes` section of free text, first
  or last. Bodies are free. Refused: a heading that matches no such
  finding (a changed severity, another review's id, an id such as
  `coordinator:C1`, any other level-2 heading) or that two such findings
  render alike, a finding's second section, a second notes section, a
  notes section between two sections (named at its heading), a line
  that holds a carriage return anywhere (a CRLF line ending or a lone CR,
  which Markdown reads as a line end; so a finding whose id holds one
  cannot be named), text before `# Findings` or between it and the first
  heading, no finding section, and an empty file. Free-form
  files, accepted until now, are refused: put their text in the notes
  section of the draft. The refusal comes after every refusal `correct`
  gave before reading the file and after `FindingsFileUnreadable`;
  nothing is published or appended, and like `FindingsFileUnreadable` it
  expires an armed waiver.
- The findings draft, and a stopped review's kept file, write a body line
  that begins with `#` after up to three spaces with a backslash before
  the `#`, so a summary cannot open a section, and end a summary's lines
  with LF even when the reviewer wrote CRLF.
- The corrector's brief shows the findings file as given, the owner's
  notes under their heading, and `HandoffApproved` still records the
  SHA-256 of the bytes given.

## 0.3.10 (2026-12-13)

Dogfood-39: gates that a comment or a second block cannot pass (audit F3,
F4 and two of its suspicions). A patch: the project log, the ledger, the
target binding, the state files' formats, the CLI and the configuration
are unchanged.

- Behavior change: a reviewer's final message with two or more fenced
  blocks tagged `json` is malformed, whatever they hold, with the reason
  `the reply holds <n> json blocks; the brief asks for one`. The review
  is `Unclassified` and records no findings and no draft. The stopped
  review's kept findings and `status`'s incomplete review treat it as a
  block that does not decode. A task review so ended records no findings
  and no draft too. The handoff file still holds the whole message.
  Until now only the last block was read, so findings followed by a
  second block holding `[]` recorded a passing review. Blocks with another
  info string, and a `json` fence inside another block, are not counted.
- Briefs: the findings request asks for exactly one fenced block tagged
  json and says a reply with more than one is not read, in the review
  briefs and the task-review brief.
- Lint: the main configuration sets `noInlineConfig`, so no
  `eslint-disable`, `eslint-disable-next-line`, `eslint-disable-line` or
  rule configuration comment switches a house rule off in any file it
  lints, `.ts` or `.js`; ESLint reports each such comment as a warning
  that it has no effect. `@typescript-eslint/ban-ts-comment` now refuses
  `@ts-expect-error`, with or without a description, as it refuses
  `@ts-ignore` and `@ts-nocheck`, in `.js` files too. Each form has its
  own must-fail fixture.
- CI: `check.yml` runs `bun run docs` between `bun run check` and
  `bun run test`, so nothing lands on `main` with a broken docs build.

## 0.3.9 (2026-12-12)

Dogfood-38: durable appends and state files (audit F1). A power loss or
kernel panic could roll back appends tarlatan had treated as done, and
could lose the bytes of files its log refers to. For a patch: the project
log, its events, tables and store version, the ledger, the target
binding's format, the state files' contents, the CLI and the
configuration are unchanged.

- Log and ledger: every writer connection sets `PRAGMA
  synchronous=FULL`, `PRAGMA fullfsync=ON` and `PRAGMA
  checkpoint_fullfsync=ON` before its first transaction and reads each
  back. SQLite's documentation says FULL syncs the WAL on every commit,
  where the default, NORMAL, syncs only at a checkpoint. It also says
  the two `fullfsync` settings select `F_FULLFSYNC` on systems that
  support it. Whether Apple's SQLite build issues `F_FULLFSYNC` on every
  commit is not verified and stays an open question. A setting that does not read
  back as set refuses the open with `ProjectLogError` or `LedgerError`,
  whose reason gives the pragma and the value read. The refused open
  runs no initialization transaction, so that transaction creates no
  tables and stamps no version, and its connection is closed. The open
  may already have created the file and switched it to WAL before the
  check.
- Files: every flush of a state-file publish (the file and its
  directory), of the target binding's creation and of the `tl-test`
  launcher goes through one flush. On macOS it calls
  `fcntl(fd, F_FULLFSYNC)` through `bun:ffi`, since `fsync` there does
  not flush the drive's cache. When that call fails with an errno, such
  as ENOTSUP, the flush falls back to `fsync`, the durability of 0.3.7,
  and the first fallback in a process prints one line on stderr with the
  path and the errno. The line says the flush is falling back to `fsync`,
  and each control character in the path is escaped as `\u{..}`. It comes
  before the `fsync`, so it is printed even when that `fsync` fails (which
  fails the publish, as in 0.3.7). When the native symbol cannot be
  loaded the publish fails; it is never skipped. On other platforms the
  flush is `fsync`, as in 0.3.7.
- Cost: measured on APFS, an append's p95 rose from 0.23 ms to 1.13 ms
  and a publish's from 0.43 ms to 7.93 ms (the task's session record).
- Dependency: `bun:ffi`, built into Bun and marked experimental
  (`docs/dependency-intake.md`); two libc symbols, loaded on macOS only.
- Order: unchanged. A file is flushed and renamed, then its directory is
  flushed, before the record that gives its path is appended.

## 0.3.8 (2026-12-11)

Claude's editors name their model. The implementer and the corrector
passed no `--model`, so they ran the account's default model, which
changed from Claude Opus 5.5 to Claude Fable 5.2 between two steps of one
session with no one choosing it. For a patch: the log, the configuration,
the target binding and the state files are unchanged.

- Argv: `implement` and `correct` launch Claude with `--model
  claude-opus-5-5` after `--verbose`, the model the Claude reviewer has
  run since dogfood-23. The reviewer's argv is now the editing argv
  itself, with the review settings. One constant, `claudeModel`, names
  the model for every Claude launch.

## 0.3.7 (2026-12-11)

Dogfood-37: earlier logged changes in every later brief. A change logged
with `tl change` reached only the briefs whose window held it, so in
Waxwing-10 a corrector called an edit the coordinator had logged before
the review "still open". For a patch: the project log, its events, the
target binding and the state files are unchanged, and so are `status`
and `close --finished`.

- Briefs: every review brief and every correction brief, Claude's and
  Codex's, `whole` and `since-last`, lists in a new section, "Changes
  logged earlier in this session", each change of the session logged
  before its window, in log order. Each entry gives the change's header
  line, then one line per path the change wrote saying whether the
  brief's tree (the tree under review, or the snapshot a correction
  corrects) has at that path what the change wrote, then the pointer to
  its patch, never the patch itself. The section follows the existing
  changes section and counts toward the brief's byte limit; only the
  window's patches become pointers. With no earlier change the briefs
  are 0.3.6's byte for byte.
- Commands: for each earlier change `review` and `correct` run `git
  diff-tree -r -z --no-renames <change tree> <tree>` before batch I. A
  run that fails, exits non-zero or prints what does not decode stops
  the command with the new `EarlierChangeUncompared`. The error holds the
  change's operation and the reason, and the CLI prints it on stderr with
  exit 1. It is a failed git read: nothing is appended, an armed waiver
  stays armed, and no client starts.

## 0.3.6 (2026-12-11)

Dogfood-36: a test file passed as its package (GitHub #8). On a Go target
the implementer and the corrector could not run a focused test through
`tl-test`: given a `_test.go` file, `go test` builds that file alone, so a
test that uses its package's code fails to build. For a patch: the project
log, its format, the target binding and the state files the versioning
rule covers are unchanged.

- Configuration: a `testCommands` entry may set `passAs`, `"files"` (the
  default, the behavior so far) or `"package"`. Any other value, or one
  that is not a string, refuses the configuration with
  `ConfigUndecodable`, the reason naming `testCommands[i].passAs` and the
  value. A configuration without it decodes as before. 0.3.5 refuses a
  configuration that sets it, so move the release clone first.
- `tl-test`: the agent still names test files, and every check runs on
  them as before, in the same order, with the same refusals; `maxFiles`
  counts the files named. For a `"package"` command the runner then gets
  each file's directory, `./<dir>` (`.` at the worktree's root), once
  per directory in the order first named, in place of the files. In that
  form a file whose directory holds `...`, which Go reads as a wildcard,
  is refused with the new reason `package-pattern`, and the runner does
  not start. A `"files"` command runs as before.
- Launch file: each test command in `tl-test.json` and its kept copy now
  holds `passAs`, written for every command, and `tl-test` reads it from
  there. A launch file without it is refused as not a valid launch file
  (DID NOT START). The owner granted a patch for this: the launch file is
  written and read by the same release within one launch.
- Briefs: a `"package"` command's line in the implement and correct
  briefs, Claude's and Codex's, ends with a sentence saying that
  `tl-test` runs the package of each named file. A `"files"` command's
  line, and every brief without a `"package"` command, are 0.3.5's byte
  for byte.
- README: the advice to use `example` for Go's import paths is
  corrected. A Go command sets `passAs` to `"package"`, and its example
  names a `_test.go` file.

## 0.3.5 (2026-12-10)

Dogfood-35: a timed-out check does not satisfy the gate (Waxwing-10's
check `mxgtlal8-b1cr1y` stopped at its 7,200 s limit, was recorded
`Failed`, and let the next review launch). For a patch (0.3.5): the
project log, its format and the target binding are unchanged, and a log
written by 0.3.4 folds to the same state.

- A check recorded `Failed` in which any command ended `TimedOut` now
  reads `NotRun(TimedOut)`, whatever the other commands did, one that
  exited non-zero included. Its `CheckEnded` still records `Failed`, so
  the log is what 0.3.4 appends, and `CheckEnded` refuses a
  `NotRun(TimedOut)`. Only a recorded `Failed` is read again: a recorded
  `NotRun` keeps its own reason, such as `CommandLost` when a later
  command was lost, even when a command timed out, and a setup that timed
  out stays `NotRun(SetupFailed)`.
- Such a check does not satisfy the check gate of `review` and
  `session close --finished`, does not refuse `tl check` or
  `tl check waive` with `AlreadyChecked`, is never `status`'s
  `satisfied`, and does not stand in the review brief's "Checks on this
  tree" or close's `check`. `status`'s `latest`, `tl await <checkOpId>`
  (same shape, `{_tag: "CheckEnded", opId, outcome}`) and `tl check`
  print `NotRun(TimedOut)`; the entries still show each command's own
  `TimedOut`. `tl check` exits 0 for it, as for any `NotRun`.
- Compatibility: the reading applies to every check in the log, those
  0.3.4 ended included. A session opened under 0.3.4 and continued
  under this release, whose current tree's only check timed out, owes
  `tl check` or `tl check waive` again before its next review or
  finished close.

## 0.3.4 (2026-12-09)

Dogfood-34: a stopped review's findings feed a correction (Pinnule lost
two valid findings this way, session mxfeoymp-h0ul23). A patch (0.3.4):
the project log, its format and the target binding are unchanged, and a
log written by 0.3.3 folds to the same state.

- `tl correct --findings <file> --waive --attest` also runs after a
  review whose outcome is unusable (`Unclassified`, `Crashed`,
  `RateLimited` or `MaxTurns`) when its recorded handoff holds the
  `Review incomplete:` marker outside fences and quotes and a findings
  block with at least one finding. The owner still gives the file,
  usually the kept `<sessionId>.<opId>.incomplete-findings.md` after
  editing it. Batch I is the usual one; its `ReviewChecked` and
  `HandoffApproved` hold the stopped review's op. The correction counts
  against `maxCorrections`. The schedule is unchanged.
- Without the marker `correct` is still refused with `WrongState`. With
  the marker and no finding it is refused with the new
  `NoFindingsToCorrect`, whose `next` gives the back-up. A missing or
  changed handoff is refused once, with `ReportsNotIntact`. A handoff
  that cannot be read for another reason fails with `StateFileFailed`,
  before a Codex corrector's pin check, and `next` shows that failure
  alone. The handoff is read once, before `correct`'s first checks, so a refusal
  for its flags after a review with no marker still lists `WrongState`.
- After a stopped review the correction brief's "Findings to address"
  opens with one paragraph: the review stopped before it finished
  verifying, and the reviewer's reason, its first 300 characters
  escaped. After a review that asked for changes the brief is unchanged.
- When a stopped session review kept findings, the launch's stderr line
  and `status`'s `incompleteReview.recovery` name the correction from
  the kept file first, then the back-up. Without kept findings both are
  as in 0.3.3, and a task review's line is unchanged.
- `next`'s `correct` line follows the new rule, from the same one read
  of the awaited review's handoff that `correct` makes; a read that
  fails shows as `StateFileFailed`.

## 0.3.3 (2026-12-09)

Dogfood-33: a writable temporary directory for the Codex reviewer
(Pinnule's report of reviews lost to refused temporary writes, and
GitHub #7). A patch: the configuration gains one optional key, `status`'s
`incompleteReview` gains `findingsFile`, and the project log and the
target binding are unchanged.

- A Codex review, a session review or a task review, gets a fresh
  temporary directory, mode 0700, under `<HOME>/.tarlatan/scratch`, the
  one place it may write. Its argv drops `--sandbox read-only` and passes
  an inline permission profile with `-c`, before the model flags: every
  path readable, the Codex home denied, the temporary directory
  writable, no network. `--ignore-user-config` stays. The review can no
  longer read `CODEX_HOME`, which holds the login; before, it could list
  it.
- The reviewer's environment gains `TMPDIR`, `TMP` and `TEMP` set to the
  directory, `TMPPREFIX` set to `<tmp>/zsh`, `XDG_CACHE_HOME` set to
  `<tmp>/cache`, `xcrun_db` set to `<tmp>/xcrun_db` (owner ruling R4),
  and each configured `reviewerCacheVariables` name set to
  `<tmp>/cache/<NAME>`, over any inherited value. `xcrun_db` moves the
  cache Xcode's tools (git or the `python3` shim) try to create under
  `/tmp`.
- The Codex reviewer's `HOME` is `<tmp>/home`, an empty directory made
  with mode 0700 in the temporary directory before Codex starts and
  removed with it, in place of the Codex home's `home/`, which the
  profile leaves read-only (owner ruling R2). A live gate had stopped
  when Vitest 5.1 could not write its API token under `$HOME`.
  `CODEX_HOME` is unchanged and still denied; the Claude reviewer and
  the Codex editor are unchanged.
- An incomplete review's findings are kept, a stopgap until a distinct
  outcome (owner ruling R3). When a review recorded `Unclassified` holds
  the marker on its own line, outside fences and quotes, and its findings
  block decodes with at least one finding, the launch writes them in the
  findings draft's format to
  `<stateDir>/<sessionId>.<opId>.incomplete-findings.md`, or
  `<stateDir>/task-review.<opId>.incomplete-findings.md`, at mode 0600.
  The stderr notice names the file or says the review left no findings,
  and `status`'s `incompleteReview` names it as `findingsFile`. The
  session's findings draft is untouched, the outcome stays
  `Unclassified` and no event is added.
- The incomplete notice is printed for every review recorded
  `Unclassified` whose final message holds the marker, whatever else
  made it `Unclassified` (owner ruling R5). Before, a malformed stream
  line, a non-zero exit or a findings block that did not decode hid the
  notice and discarded the findings; now a malformed stream keeps them,
  and a block that does not decode, or is missing, gets the notice
  saying the review left no findings. `status` names the findings file
  only when lstat finds a regular file at that path; for a missing file
  or a link it names none.
- The notice and the findings file follow the marker alone, whatever
  the outcome (owner ruling R8): a review recorded `Crashed`, `RateLimited` or
  `MaxTurns` whose final message holds the marker gets them as an
  `Unclassified` one does, and `status` shows its `incompleteReview`.
  The recorded outcome and its precedence are unchanged; a run with no
  final message gets neither. Before, a crash, a usage limit or max
  turns hid the notice and discarded the findings.
- A spawn that throws instead of starting the client (Bun refuses a NUL
  in argv so) fails the launch with `ClientStartFailed` and closes the
  raw output file. Before, it ended the command with a defect, and a
  Codex review, the Codex editor or Claude editing with test commands
  left its temporary directory in place and warned that the client
  might still run.
- Configuration: `reviewerCacheVariables`, an optional list of variable
  names, empty by default; a malformed, reserved or repeated name, or a
  value that is not a list, refuses the file with `ConfigUndecodable`
  naming the index. Not part of the target binding. v0.3.2 refuses a
  configuration that holds it.
- With `HOME` unset a Codex review is refused with `TestLaunchPathRefused`
  ("HOME is unset"), as the Codex editor is; there is no fallback to the
  system temporary directory. A temporary directory that would lie in,
  or hold, the worktree, a git directory or the Codex home is refused
  with `ProfilePathUnsafe` before Codex starts.
- Briefs: the Codex review brief and the task review brief say that
  temporary files and caches go under `$TMPDIR` and that a refused write
  the reviewer makes anywhere else is a denial, in place of the exception for a failed
  temporary or cache write. The task review's "Where you read" allows
  `$TMPDIR`. Claude's review brief keeps the old exception.
- Briefs: the same two briefs also say that process listing (`ps`,
  `pgrep`, `top`) is not available in the sandbox, so the reviewer runs
  each check in the foreground, bounded where it can (for example
  `timeout 600 <command>`), and never starts one in the background to
  watch it; that in a `sh` or `bash` script a here-document's input goes
  to a file under `$TMPDIR` (zsh's here-documents work); and that a check
  which cannot finish or run for these reasons is reported and the
  review continues, with no stop. A denied effect still stops the
  review. This follows Pinnule's third lost Codex gate and a probe under
  the review profile
  (`research/live/reviewer-process-probe-2026-12-09.md`), in which
  process listing and `sh` and `bash` here-documents were refused
  whatever the filesystem granted.
- Briefs: the same two briefs also say that diagnostics from git,
  `python3`, `xcrun`, `xcodebuild` or another Xcode tool, such as a
  cache file it could not create or a cache or fs-event warning, are
  harmless when the command succeeds and are not a denial (owner ruling
  R4).
- Briefs: the same two briefs also say that when a command fails because
  a tool it runs was refused a write, a process list or a system service
  outside `$TMPDIR` (a cache, a shim, a token, `ps`), the reviewer reports
  that check as not runnable in the sandbox, with the error, and
  continues the review, since the owner's check runs the full suite. A
  write the reviewer itself aims outside `$TMPDIR`, or at a protected
  path, still stops the review (owner ruling R6).
- Briefs: every reviewer's denial rule, in Claude's review brief, the
  Codex review brief and the task review brief, now says that a task
  fact the reviewer cannot verify with the commands it is allowed is not
  a reason to stop: it names the fact in its reply, as a finding if it
  matters, and continues (owner ruling R7). Pinnule reported a Claude
  review that stopped because it could not verify a fact its allowed
  commands cannot check.
- A launch's temporary directory, the reviews', the Codex editor's and
  Claude's with test commands, is now removed whenever the client never
  started or has exited, a failed step included, and left in place with
  one line on stderr naming it while the client may still run. Before,
  it was removed only after a clean run.

Dogfood-32: a valid test argument in the brief, and an incomplete review
explained (GitHub #8, and the reporting half of #7). A patch: the
configuration and `status` gain fields, nothing is removed, and the
project log, the launch file and the target binding are unchanged.

- Configuration: a `testCommands` entry may hold `example`, one file
  argument that must pass `tl-test`'s own argument check for that
  command. It must be a non-empty string, must not start with `-`, must
  be a plain relative path and must match one of the command's own
  `files` patterns. Anything else refuses the file with
  `ConfigUndecodable`, whose reason gives `testCommands[i].example` and
  why. The check reads the
  text only: it does not prove the file exists or selects a test.
  Absent, the decoded command has no `example` key. It is not part of
  the target binding or the launch file. v0.3.2 refuses a configuration
  that holds it.
- Briefs: in the implement and correct briefs, Claude's and Codex's, a
  command with an example shows `; e.g.` after its call, followed by the
  call with the example; a command without one keeps v0.3.2's line. The rules of a run
  gain one: `tl-test`'s REFUSED result concerns the arguments and is no
  denial, so the agent fixes them and runs again.
- `tl-test`: a `no-pattern-match` refusal prints one line that lists the
  selected command's patterns before its result line, which stays last
  and unchanged, exit 4. The patterns are shown as configured, with
  non-ASCII characters kept; only a character that would break the line
  is escaped. Every other refusal prints as before.
- When a review is recorded `Unclassified` only because its reviewer
  wrote `Review incomplete: <reason>` (its client ran cleanly and its
  findings block decodes), the launch prints one line on stderr after
  its result:
  the reason's first 300 characters, with control characters escaped
  and backslashes doubled, and how to complete the review. For
  a session review it names `tl back-up` to the step before the
  review, the checks (`tl check` or `tl check waive`) and `tl review
  --waive --attest`; for a task review it names the checks and a rerun
  with `--include`, the task's path quoted as one shell argument on
  one line. A crash, a
  signal, a usage limit, a refused model or a malformed stream decides
  first and prints no such line. The outcome stays `Unclassified`.
- `status`: the report gains `incompleteReview`, the open session's
  latest review when it is such a review and its handoff is still at its
  recorded digest, with the reason and the recovery; none otherwise.
  One read of that handoff judges both this and its `handoffIntact`.

## 0.3.2 (2026-12-09)

A configurable Codex model, for a login that does not offer
`gpt-6.2-sol` (dogfood-31, GitHub #1). A patch release: the
configuration and `status` gain fields, nothing is removed, and the
project log is unchanged.

Dogfood-31: a configurable Codex model (owner, 2026-12-09; GitHub #1).
A patch: the configuration and `status` gain fields, nothing is
removed, and the project log is unchanged.

- Configuration: an optional `models`, `{ "codex": "<model>" }`, the
  model each Codex launch passes to `-m`, whatever its role; absent or
  `{}`, it is the verified `gpt-6.2-sol`, so a v0.3.1 configuration
  reads as before. A model is 1 to 100 ASCII letters, digits, `.`, `-`
  and `_`. Its first character is a letter or digit. Another key, a
  `models` that is not an object or a malformed model refuses the file
  with `ConfigUndecodable`, whose reason gives the field. `models` is
  not part of the target binding. v0.3.1 refuses a configuration that
  holds it.
- Configuration: an `acceptedPins` entry may hold `model`, under the
  same rule. An entry without it accepts its version with the verified
  model only. Two entries with the same version and model (an absent
  model counting as the verified one) are refused; one version may be
  accepted with several models.
- Behavior: the configured (`pins.codex`, `models.codex`) pair is
  judged against each profile's verified pair: verified when both are
  equal, accepted when an entry names that version with that model,
  else refused with `CodexPinUnverified`, whose fields still name the
  pins alone. The effort stays `medium`. With the default model every
  Codex argv is v0.3.1's byte for byte. Claude is not affected.
- Behavior: when Codex ends a run because the login does not offer the
  model ("model is not supported when using Codex with", in the failure
  that ended the run: the last `turn.failed` with a message, or the last
  `error` when no `turn.failed` has one; a missing, empty or blank
  message names no cause), the outcome stays `Unclassified` and the launch
  prints one line on stderr after its result. The line gives the
  configured model and the fix. A usage limit still ranks first
  (`RateLimited`). `ModelRefused` as an outcome is a v0.4 candidate.
- Behavior: `CodexCost.model` in `StepCostRecorded` is the model passed
  to `-m`, for session steps and task reviews; before, it was the review
  profile's model whatever ran.
- Status: `reviewProfile` and `editingProfile`, and `StateMissing`'s
  `reviewProfile`, gain `model` after `configured` and `verifiedModel`
  after `verified`. `matches` still compares the versions alone;
  `trust` judges the pair.
- Known limit: no event records whether a pair was verified or
  accepted, and a step with no cost record (no completed turn) does not
  show the model it ran.

## 0.3.1 (2026-12-08)

`next`'s verdicts for the Codex reviewer, the task review and close's
HEAD (dogfood-28); owner-accepted Codex versions with `acceptedPins` and
the pin's `trust` in `status` (dogfood-29); and `.agents` protected from
editing agents, a containment fix (dogfood-30, GitHub #4). A patch
release: the configuration and `status` gain fields, nothing is removed,
and the project log is unchanged.

Dogfood-30: `.agents` is a protected name, a containment fix (GitHub #4,
reported from the owner's work machine; owner, 2026-12-08).

- Behavior: `.agents` joins the protected names, right after `.codex`,
  at any depth and in any letter case. Codex loads a repository's skills
  from `.agents/skills`, and v0.3.0 let an editing agent write a skill
  there that the next Codex agent would load. Claude's editing settings
  deny sandbox writes to the top-level `.agents` and
  `Edit(/<worktree>/**/.agents/**)` at any depth; the review settings,
  which reuse the editing sandbox, deny it too. Codex's editing profile
  marks `.agents` read-only under `:workspace_roots`, with an exact entry
  for each nested `.agents` in the start tree. The end-of-step check
  turns a `Success` implement or correct that changed a path with an
  `.agents` component, an ignored untracked file under it included, into
  `ProtectedPathChanged`, when the end snapshot was kept and the changed
  paths could be read. Any other client verdict stays as it is, and a
  comparison that cannot be read records `Unclassified`. Codex's
  implement and correct briefs name it.
- Behavior: a worktree whose `.agents` or `.agents/skills` is a link,
  as tarlatan's own is, still passes when the attempt leaves the link as
  it was; a `Success` attempt that retargets or replaces the link ends
  `ProtectedPathChanged` under the same conditions.
- Which protected names are directories (`.claude`, `.codex`,
  `.agents`) is defined once beside the list, and Codex's brief builds
  its list of names from the list, so every consumer takes a name from
  the one list.

Dogfood-28: `next`'s verdicts for the Codex reviewer, task review and
close's HEAD (owner ruling R9 of dogfood-27; the inventory of
2026-12-08).

- Behavior: each `next` line shows what its command reports, in the
  command's order: the first step that refuses decides, and its reasons
  alone are shown. A `review` line whose reviewer is Codex (first,
  between or gate) shows `CodexPinUnverified` alone when the review
  command would refuse the Codex pin (since dogfood-29, a pin neither
  verified nor accepted by the owner), then the rules' reasons, then
  `CodexHomeRefused` or `CodexLoginMissing` once the rules allow it; a
  directory of the Codex home the review would create no longer refuses
  it. The `task review` line shows the pin, then `RestoreHeld` alone
  under a held restore, then the rules, then the home and login. A
  Claude review is judged as before.
- Behavior: the `session close --finished` line judges its rules with
  no HEAD and, only when they pass, reads the session worktree's HEAD as
  close does and judges again, so it shows `HeadMoved` from close's own
  read, or the read's failure as `GitCommandFailed` or
  `GitOutputUndecodable`, in the text and in `--json`. `next` makes this
  read at most once, skips it when an earlier check has already refused
  the line, and does not make it where `status` skips its worktree
  check.
- CLI: `next`'s line `judged presuming the lock and --attest, the
  snapshot checks undecided` becomes `judged presuming the lock,
  --attest, setup, settling, file reads, preparation and admission; the
  snapshot checks undecided`.

Dogfood-29: an owner-accepted Codex pin (owner, 2026-12-08).

- Configuration: an optional `acceptedPins`, a list of `{ "client":
  "codex", "version": "codex-cli X.Y.Z", "note": "<why>" }`, the Codex
  versions the owner accepted beside the verified `codex-cli 0.170.0`;
  absent, it is empty. It is not part of the target binding. Decoding is
  strict: an unknown or missing key, a client other than `codex`, a
  version `codex --version` would not print, a note that breaks a
  change's note rules, or a version given twice refuses the whole file
  with `ConfigUndecodable`. The reason names `acceptedPins` and the
  entry's index.
  A release before v0.3.1 refuses a configuration that names it.
- Behavior: a `pins.codex` equal to an accepted version passes the
  review and the editing profile's pin check, in `review`, `task review`
  (before its lock and under it), a Codex `implement` or `correct`, and
  `next`, where v0.3.0 refused it with `CodexPinUnverified`. Any other
  pin is refused as before, with the same fields. The installed-version
  check (`PinMismatch`) is unchanged, and Claude is not affected. The
  verified literals are unchanged.
- Status: the report's `reviewProfile` and `editingProfile`, and
  `StateMissing`'s `reviewProfile`, gain `trust` after `matches`:
  `{"_tag":"PinVerified"}`, `{"_tag":"PinAccepted","note":"<note>"}` or
  `{"_tag":"PinUnverified"}`. `matches` keeps its meaning and is `false`
  for an accepted pin; read `trust` for whether a command will refuse.
- Known limit: nothing ties an entry to a probe; the README gives the
  procedure (E1 and E2 run against the version, the record kept, the
  entry's note naming it). No event records a pin, so the log cannot
  show whether a step ran under an accepted or a verified version.

## 0.3.0 (2026-12-08)

The shared session record, client selection, agent-run tests and task
review, agent-friendly commands, `tl check` and its gates (dogfood-10 to
27), and Codex as implementer and corrector. A minor release: it changes
the project log, the CLI, the configuration and the briefs. Read
"Upgrading from 0.2.x" first.

### Upgrading from 0.2.x

- Formats: the project log's known format is now 5, up from 2. A log is
  raised inside the append that needs it, never lowered. In practice:
  the first launch or task review raises a log at 1 to 3 to 4
  (`LauncherRecorded`, `StepCostRecorded`); the first `tl change`, the
  first `tl check` or `tl check waive`, the first `session open`
  (`PolicyRecorded`) or the first session review (`ReviewScoped`) raises
  it to 5. A target's first `session open` under this release therefore
  moves its log to 5. The shared ledger stays at format 1.
- What older releases do with a format-5 log: v0.2.0 to v0.2.3 know only
  format 2. Every command that opens a log above 2 fails with
  `StoreVersionNewer` (`found` 3, 4 or 5, `known` 2), so an older build
  never misreads it, and there is no way back. Take the release between
  sessions, with no session open, and copy the state directory's
  `log.sqlite` (with its `-wal` and `-shm` files, while no `tl` runs)
  first if you may want to compare. A session opened under 0.2.x has no
  `PolicyRecorded`; finish or close it before upgrading.
- Configuration: this release reads `testCommands`, `taskReview`,
  `clients` and `checks`. A 0.2.x build refuses a configuration that
  names any of them, so a target that adds one cannot return to 0.2.x
  either. A configuration with none of them reads as it did.
- Runtime and dependencies: CI and the documented runtime move from Bun
  1.3.6 to 1.4.5; on Linux, run `tl check` under Bun 1.4.5 or later.
  markdown-it 14.3.3 is a new runtime dependency, for the `Review
  incomplete:` marker scan. Its own dependencies were already installed
  through TypeDoc, so `bun.lock` gains only its entry; run `bun install`
  in the release worktree.
- Default review schedule changed. With no `clients` key, a session
  opened after the upgrade follows the default schedule: Codex reviews
  first, on the whole tree; after a correction, Claude (Opus) reviews the
  changes since the last review; after a passing review that is not the
  gate, Codex reviews the whole tree as the gate. In 0.2.x every round
  was Codex on the whole tree. To restore Codex on every round, set
  `"clients": { "reviewer": "codex" }` in the configuration, or pass
  `--reviewer codex` to `session open`. A session opened before the
  upgrade keeps the plain map `reviewer: codex`, and its `review` with no
  flags is Codex on the whole tree. The schedule is recorded at `session
  open` (`PolicyRecorded`), so editing the configuration later changes
  nothing for an open session.
- A gate review is owed at close. `session close --finished` is refused
  with `GateReviewOwed` until a review of the whole tree by the policy's
  gate client (Codex by default) has passed and no usable correction
  followed it. `--without-gate --note <text>` closes anyway and records
  `GateWaived`. Under `reviewer: codex` every passing review is a gate
  review.
- With a `checks` block, a check is owed before every review and before
  `session close --finished`: both are refused with `CheckRequired`
  until a `tl check` has completed on the session's current tree or the
  owner has waived it there with `tl check waive`. `review --waive` and
  `--without-gate` do not skip it. A session open at the upgrade is not
  migrated: its next review or finished close asks for `tl check`.
  Without `checks` nothing is gated.
- Hand edits must be logged. `implement`, `review`, `correct` and `close
  --finished` refuse a worktree that differs from the session's current
  tree with `Drift` (up to 50 paths listed). Log an edit with `tl change
  --by owner|coordinator --note <reason>`, or put it back by hand. A
  current tree that was never kept refuses with `CurrentTreeUnknown`.
- Launch commands print less. `implement`, `review`, `correct` and `task
  review` no longer echo the client's event stream on stdout: stdout is
  one JSON result, the stream goes to the raw file, and `--follow` copies
  it to stderr. A script that read the stream from stdout must read the
  raw file or use `--follow`.
- Pins and logins: a pin is required only for a client some role uses,
  the task review counting as Codex's. A Codex review, implement or
  correct needs the verified Codex pin (`codex-cli 0.170.0`) and the
  reviewer's login, which the Codex editor shares; targets signed in
  under 0.2.x need no new login. A Claude step needs only Claude's pin.
  Claude's editing profile also changes (it allows `rg` and denies the
  client's outward tools); the published settings file is rewritten at
  the next launch.
- Node 26 or later must be on `PATH` only for a target that configures
  `testCommands`. Agent-run tests are claimed on macOS only.
- Every Codex launch still needs `--waive`: the Codex windows are not in
  the default policy.

### Formats

- Log format 5. Events by the format that needs them:
  - 3: the task review events (`TaskReviewIntended`, `TaskReviewLaunched`,
    `TaskReviewRecorded`), `TaskRulingAdded`, `TaskReviewChecked`, and a
    `RulingAdded` with `fromTaskRuling`.
  - 4: `StepCostRecorded` and `LauncherRecorded` (appended with a step's
    or task review's intent).
  - 5: `ChangeRecorded`; `SnapshotKept` at the point `KeptAtChange`;
    `PolicyRecorded` (right after `SessionOpened`, with the six resolved
    settings and where each came from); `ReviewScoped`; `ClientChosen`;
    `GateWaived`; a `ReviewChecked` with `changes`; the check
    events (`CheckIntended`, `CheckCommandStarted`,
    `CheckCommandRecorded`, `CheckEnded`, `CheckWaived`); `PathsDeleted`;
    and a `Finished` whose outcome is `ProtectedPathChanged`.
- Each event needs a format; an append raises a log to the highest its
  batch needs, only when that is at least 2 and above the log's version.
  An event of an earlier format never raises a log past that format
  (`ReviewChecked` without `changes` still needs 1, as does every other
  `Finished`).
- A change's tree is kept on `refs/tarlatan/<sessionId>/<opId>/change` and
  its patch is published as `<sessionId>.<opId>.change.patch` in the state
  directory. The state directory gains `claude-review-settings.json`, the
  per-task-review `task-review.<opId>.*` files (mode 0600), each check
  command's output as `<sessionId>.<opId>.check.<index>.output`, a
  check's working directory under `checks/<opId>`, the Codex editing
  profile at `codex-home/codex/config.toml`, and, for test commands,
  `tl-test.sh`, `tl-test.json` and a kept
  `<sessionId>.<opId>.tl-test.json` per launch.
- New entry point: `node <release>/src/facade/tl-test.ts <launch file>
  <name> <file>...` (see "Agent-run tests"). Its launch file is JSON,
  `{ worktree, tmpDir, testCommands }`.

### CLI

- Session record: `tl change --by owner|coordinator --note <reason>`
  logs a hand edit and prints a `ChangeLogged` object. `session close
  --finished` also prints `postReviewChanges` and, with `checks`
  configured, `check`. `status` gains `policy`, `policySources`,
  `nextReview`, `costs`, `report.changes`,
  `report.state.session.currentTree`, `report.state.session.checks`,
  `postReviewChanges`, `postReviewTrees`, `awaitedFindings` (with
  `qualifiedId`), `editingProfile`, `deletions` and the review's scope
  and any departure.
- Checks: `tl check [--again] [--follow]` runs the configured commands
  on a fresh export of the session's current tree, records each
  command's ending, duration and output, and prints `{ opId, tree,
  outcome, commands }`, the outcome `Passed`, `Failed` or `NotRun`. It
  exits 0 for every recorded outcome but `NotRun(OutputUnpublished)`.
  `tl check waive --note <reason>` records the owner's waiver for the
  current tree and prints `{ opId, tree, note }`. A check is not an
  attempt; `tl await <opId>` and `--follow` work on it. A check is
  refused while any check in the project log still runs
  (`CheckStillRunning`), and on a tree that a completed check already
  covers unless `--again` is given (`AlreadyChecked`).
- Client selection: `session open` takes `--implementer`, `--corrector`,
  `--reviewer`, `--first-reviewer`, `--between-reviewer`,
  `--gate-reviewer` and `--between-scope`. `review` takes `--client
  claude|codex`, `--scope whole|since-last` and `--reason <text>`;
  `implement` and `correct` take `--client claude|codex` and `--reason`.
  A client or scope other than the schedule's needs a `--reason`
  (`DepartureNeedsReason`), and a reason with no departure is refused
  (`NoDeparture`).
- Task review: `task review <task file> [--include <file>]...`, `task
  status <task file> [--json]` and `task ruling add --task <task file>
  --text <text> [--supersedes <rulingId>] [--settles <opId>:<findingId>]...`.
  `session open` copies the task's rulings in force into the session and
  records `TaskReviewChecked`.
- Agent-administered commands: `next [--json]` lists what the session's
  rules allow now, with `check` between `implement` and `review` and the
  editor on the `implement` and `correct` lines; `await [<opId>]
  [--timeout <seconds>]` waits for an operation's end record;
  `overrule [<reviewOpId>:]<findingId>` takes a qualified finding id;
  `--follow` on `implement`, `review`, `correct`, `task review` and
  `check`; a `{"_tag":"Launching","opId":...}` line on stderr once an
  intent is in the log.
- `next` follows owner ruling R9 (it reports what the command reports)
  in the log phase: where `implement`, `correct`, `review` or `close
  --finished` stops on the log alone, `next` shows those reasons alone.
  The rest of R9 is not built; see "Known issues".
- Printed results gain `rawPath` and `handoffPath` on `AttemptRecorded`
  and `cost` on attempts and task reviews. `AttemptRecorded.cost` admits
  `CostUnrecorded`, printed only by `await`.
- New refusals include `Drift`, `CurrentTreeUnknown`, `NothingChanged`,
  `GateReviewOwed`, `NoGateOwed`, `NoReviewOwed`, `ChangePatchChanged`,
  `ChangePatchUnreadable`, `BriefTooLarge`, `DepartureNeedsReason`,
  `NoDeparture`, `ClientUnpinned`, `WritablePathsNeedClaude`,
  `CheckRequired`, `CheckOutputChanged`, `CheckOutputUnreadable`,
  `ChecksNotConfigured`, `CheckStillRunning`, `AlreadyChecked`,
  `AlreadyWaived`, `ProcessListingUnreadable`, `TaskNotReviewed`,
  `NotARegularFile`, `TaskReviewBriefTooLarge`, `TaskRulingUnknown`,
  `TestProgramMissing` and `TestLaunchPathRefused`.

### Configuration

- `testCommands`: a list of `{ name, command, files, timeLimitSeconds
  (1 to 540), env?, maxFiles? (default 50), writablePaths? }`. A
  malformed entry refuses the whole configuration. Not part of the target
  binding.
- `taskReview: { client: "codex", required }`: with `required`, `session
  open` refuses a task with no usable review at its digest.
- `clients`: `{ implementer?, corrector?, reviewer? }` or `{ implementer?,
  corrector?, review?: { first?, between?, gate?, betweenScope? } }`,
  each client `claude` or `codex`. `reviewer` with `review`, and an
  unknown key, refuse the file, with the path in the reason. A
  Codex-only configuration names no Claude pin; one that gives a role to
  a client with no pin is refused (`pins: no pin for <client>, which
  <role> uses`).
- `checks: { setup?, commands }`: `setup` is an argv and
  `timeoutSeconds`; each of at least one command has a `name`, an
  `argv`, `timeoutSeconds` and an optional `stopOnFailure`, and none is
  named `setup`. It is decoded strictly. It is configuration and stays out
  of the binding, so a changed block voids no check.

### Behavior

- Review selection. A review passes when it succeeded, or asked for changes with
  at least one finding, every one overruled. A gate review is a review of the
  whole tree by the policy's gate client (Codex by default) and stands until a
  usable correction follows it. `review --client claude` runs Claude Opus
  read-only, with Bash limited to read-only commands; tarlatan records its
  findings and their draft as it records Codex's, with its cost, and no rollout.
  A `since-last` brief adds "Since the last review": both trees, the paths
  changed, the findings the last correction was given and the owner's rulings on
  them, and asks the reviewer to report every ruling the tree does not yet
  satisfy.
- The accepted set. `correct`, the re-review after an overrule and
  `session close --finished` accept every tree that changes logged with
  `tl change` reached from the reviewed tree, so a change logged after a
  review no longer refuses them with `TreeChanged`. A back-up to the step
  before the line's last attempt restores that attempt's start; every
  other back-up restores its target's own tree.
- Checks. A check exports the current tree into the state directory,
  runs the setup and each command there under the process-group holder
  `tl-test` uses, with its time limit, and publishes each command's
  output with its digest. With `checks` configured, `review` and
  `session close --finished` need a completed check (`Passed` or
  `Failed`) or a waiver of the open session on the current tree;
  otherwise they are refused with `CheckRequired`, from the log alone.
  The refusal appends nothing and keeps an armed quota waiver. A failing check
  refuses nothing: the reviewer reads its endings.
- Codex as implementer and corrector. `implement` and `correct` launch
  Codex when the policy or a departure names it, on the verified Codex
  pin, with the reviewer's Codex home and login. Tarlatan writes a
  permission profile, `tl`, that lets commands read anywhere and write
  only the worktree and a per-launch temporary directory (also `TMPDIR`,
  `TMP` and `TEMP`), denies the Codex home, keeps the git directories and
  the protected names read-only, and allows no network. Codex has no
  command allow-list; the sandbox is the boundary. A test command that
  names `writablePaths` refuses a Codex launch
  (`WritablePathsNeedClaude`). `session open` checks the pins of the
  policy its flags resolve (`ClientUnpinned`).
- Protected paths. After every clean editing attempt, of either client,
  tarlatan compares the start and end trees, and the ignored paths with
  a protected name. A change to a path with a protected name
  (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.claude`, `.codex`,
  `.mcp.json`, `.gitattributes`, `.gitmodules`, at any depth, in any
  letter case) makes the attempt unusable with `ProtectedPathChanged`;
  the way on is `back-up`, or a logged `tl change` for a change the
  owner wants. Paths a clean attempt deleted are recorded
  (`PathsDeleted`) and listed in `status` and the next review brief.
- A Codex run with a completed turn, no `turn.failed` and exit 0 is
  clean even when its stream holds an `error` event, which Codex emits
  for an error it retries; such a review was `Unclassified` before. The
  Codex review argv gains `--strict-config`, turns web search off and
  disables multi-agent, goals, memories, image generation, agents and
  the user-input tool. A `codex/config.toml` in the Codex home is
  allowed; a review still ignores it.
- A Codex review or task review whose stream reports "hit your usage
  limit" is `RateLimited` with no window (it was `Unclassified`); `status`
  offers the back-up and no quota hold is written. A Claude step cut off
  by the usage limit was already `RateLimited` since 0.2.2.
- Each step and task review records its cost as its client reported it,
  per model for Claude and summed over turns for Codex. A missing field is
  left out and never fails the step.
- Agent-run tests: with `testCommands`, `implement` and `correct` check
  the programs, Node 26, the writable paths and the launch areas before
  admission, make a temporary directory, write `tl-test.sh` and the
  launch file, and launch with a raised Bash timeout; `tl-test` runs one
  command on named files in its own process group, bounded by the time
  limit, and prints the tail and a result line. Codex runs `tl-test`
  from its shell.
- Task review reads the task file through a descriptor that never blocks,
  records the worktree's HEAD and a digest of its uncommitted changes, and
  holds the project lock for the whole run. It needs neither a grant nor
  `--waive`.
- The process listing gains a `stat` column and a UTC-rendered copy beside
  the local one `status` keeps using.

### Briefs and profiles

Briefs and the published profile are not a compatibility surface; the
changes are listed here.

- The implement and correct briefs open with "Progress", which asks the
  agent for a numbered checklist, posted first and again, ticked, at
  each milestone. They gain a "Denials" section (a refused read or edit
  in the working directory goes to the file tools, a refused effect is
  quoted in the handoff and stops the agent, a failed temporary or cache
  write is not a denial, files to delete are listed for the coordinator)
  and "Searching". The review briefs gain the stop rule.
- A reviewer that stops writes `Review incomplete: <reason>` before its
  final block. Such a review records `Unclassified`, no findings and no
  draft, where before it could pass. The marker counts only outside code
  and quotes, as markdown-it's CommonMark preset parses them.
- The review brief shows "Logged changes since the last review" and the
  correction brief "Changes logged since the review", with each change's who
  logged it and why, with the paths it touched and its patch (inline up to 400
  lines and 32 KiB, else a pointer; a patch holding a NUL is always a pointer),
  within one argument's limit of 131,071 bytes. Past it, `review` and `correct`
  refuse with `BriefTooLarge`.
- Every session review brief has "Checks on this tree" when a check or waiver
  stands on the reviewed tree. For a check it shows each command's argv and how
  it ended, with its time and the tail of its output (at most 120 lines and
  8,192 bytes); for a waiver, the owner's note. After an attempt that deleted
  paths, the next review brief lists them under "Deleted by the previous step".
- With test commands, the implement and correct briefs list each command
  and the rules of a run; the review brief calls every test claim in the
  handoff unverified. The task-review brief holds the task exactly as
  decoded, the task's rulings in force and its include files labeled as
  the drafter's material.
- The editing briefs have Codex variants: "your shell" for "the Bash
  tool", edits with `apply_patch`, and tests only through `tl-test`.
- Claude's editing profile allows `rg`, bare and with arguments, and
  denies the client's outward tools (`Task`, `Skill`, `Workflow`,
  `SendMessage` and the rest slice 0's probe found).

### Known issues

- `tl next` can still disagree with a command; the places are listed in
  `research/next-phase-inventory-2026-12-08.md`. For a Codex review (the
  verified reviewer pin, the reviewer's Codex home or its login), for
  `task review` (the verified pin, the login) and for `session close
  --finished` when HEAD cannot be read the way the command reads it,
  `next` can say allowed where the command then refuses. `next` also
  presumes checks it does not model, such as the target's layout and git
  home, some file reads and the Claude editor's launch preparation, so a
  command it allows can still fail on one of them. Elsewhere `next` may
  list extra refusal reasons beside the command's. 0.3.1 fixes the
  verdict-level cases; 0.4 gives `next` and the commands one shared
  phase list.

### Changes in detail

The entries below were written slice by slice, newest first. Where a
later slice changed what an earlier entry says, the later entry stands.

Dogfood-27, slice G of the shared session record: the check gates.

- Behavior: with a `checks` block configured, `review` (every kind, the
  owed gate review included) and `session close --finished` are refused
  with `CheckRequired` for the current tree until a completed check
  (`Passed` or `Failed`) or a waiver of the session stands on that tree.
  The refusal comes from the log alone, appends nothing and keeps an armed
  quota waiver. `review --waive` and `close --without-gate` do not skip it;
  a failing check refuses nothing. It is judged beside the state rule, so
  a review or finished close refused for its state on an unchecked tree
  names `CheckRequired` too. Without `checks` nothing changes. A
  session open at the release is not migrated: its next review or
  finished close asks for `tl check`.
- Behavior: every session review brief has "Checks on this tree" when a
  check or waiver stands on the reviewed tree. For a check it shows each
  command with its recorded argv, then its ending with the time it took,
  then the tail of its output: at most 120 lines and 8,192 bytes, decoded
  leniently, a NUL shown as U+FFFD. For a waiver it shows the note. An
  output file changed since its digest refuses the review with
  `CheckOutputChanged`, a missing one with `CheckOutputUnreadable`.
- CLI: `session close --finished` prints `check`, right after `attests`,
  with the check or waiver on the final tree, when `checks` is configured.
  `next` lists `check` between `implement` and `review`, judged as `tl
  check` judges it.
- Behavior: `status` adopts the log read it judged its checks over for
  every field, its store version included; that later read is a fresh
  read-only read of the log. `next` shows the log phase's reasons alone
  where a command stops there, so a Codex `implement` under a held
  restore shows `RestoreHeld` without `CodexLoginMissing` beside it.
  `tl check --follow` scans each byte of output once. The
  `Review incomplete:` marker is found with markdown-it in CommonMark's
  preset, which decides which lines are code or quoted.

Codex editing, slice 2 (design 2026-12-07, owner approval D1 to D14),
built outside the dogfood loop: Codex implements and corrects.

- CLI: `implement --client codex` and `correct --client codex` launch
  Codex when a `--reason` gives the departure; a `--client` other than the
  session's recorded editor without a reason is refused with
  `DepartureNeedsReason`, as for `review`. `NoEditingProfile` is gone.
  `session open --implementer codex` and `--corrector codex` are
  accepted.
- Configuration: `clients.implementer` and `clients.corrector` take
  `codex`. A pin is required only for a client some role uses, the task
  review counting as Codex's, so a Codex-only configuration names no
  Claude pin; one that uses a client with no pin is refused with `pins:
  no pin for <client>, which <role> uses`.
- Behavior: a Codex implement or correct is refused with
  `CodexPinUnverified` unless the Codex pin is `codex-cli 0.170.0`, and
  with `WritablePathsNeedClaude` when a test command names
  `writablePaths`. It checks the Codex home and login as a review does,
  lists the start tree with its directories, makes a per-launch temporary
  directory under the scratch directory with or without test commands,
  writes the permission profile `tl` to `codex-home/codex/config.toml`
  after admission and reads it back, and runs with `TMPDIR`, `TMP` and
  `TEMP` set to that directory, which it removes once the step settles.
  Its rollout is recorded with the review's rollout events.
- Behavior: the profile's `[shell_environment_policy.set]` names `TMP`
  and `TEMP` beside `TMPDIR`.
- Behavior: `status` reads the version only of a client with a pin and
  lists only those in `pinsMatch`; it shows `editingProfile`, the editing
  profile's pin check, and `deletions`; its `rollouts` include a Codex
  implement or correct. `next` also refuses a Codex implement or correct
  line with `CodexPinUnverified`, `CodexHomeRefused` or
  `CodexLoginMissing`.
- On-disk format: `PathsDeleted`, the paths a clean editing attempt
  deleted, follows `StepCostRecorded` in batch F and needs log format 5.
  The next review's brief lists them in "Deleted by the previous step".
- On-disk format: `PolicyRecorded` and `ClientChosen` may name `codex`
  as implementer or corrector (format 5, unreleased).
- Behavior (review finding R1): the end-of-step check also judges ignored
  untracked files, which no snapshot holds. Before and after an implement
  or correct it lists the ignored paths with a protected component at any
  depth, in any letter case, with `git ls-files --others --ignored
  --exclude-standard` and protected-name pathspecs, and compares what is
  at each. An attempt that creates, changes or removes one, such as an
  ignored `pkg/AGENTS.md`, records `ProtectedPathChanged`; a listing that
  cannot be read records `Unclassified`.
- Behavior (review finding R2): `session open` checks the pins of the
  policy its flags resolve. A Codex-only configuration opened with
  `--implementer claude`, or with any flag that gives a role to a client
  with no pin, is refused with `ClientUnpinned { role, client }` before
  the task copy is published or the opening snapshot kept.
- Behavior (review finding R3): `next` refuses a Codex implement or
  correct line with `WritablePathsNeedClaude` when a configured test
  command names `writablePaths`, as the launch does, after
  `CodexPinUnverified` and before the Codex home's refusals.
- CLI (review finding R4): `next` shows the editor on the `implement` and
  `correct` lines of an open session, as `implement (<client>):` and
  `correct (<client>):`, like the review line's reviewer. `--json` adds
  `editor` to those lines.
- CLI (review finding R6): the usage text and the facade's synopsis list
  `claude|codex` for `session open --implementer` and `--corrector` and
  for `implement` and `correct --client`. The login instructions say a
  Codex `implement` or `correct` prepares the Codex home as a review does.

Codex editing, slice 1 (design 2026-12-07, owner approval D1 to D14): the
pure and Format parts, and the protected-path check for Claude's editing
attempts. Slice 1 had no Codex editing launch; slice 2, above, adds it.

- Behavior on upgrade: an implement or correct whose client ran cleanly
  is judged after the run by the paths it changed. When a changed path
  holds a protected name (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,
  `.claude`, `.codex`, `.mcp.json`, `.gitattributes`, `.gitmodules`) at
  any depth and in any letter case, the attempt records
  `ProtectedPathChanged` with those paths. It is unusable: the way on is
  `back-up` or `session close --abandoned`, and a protected change the
  owner wants is made with `tl change`. Claude's sandbox denied those
  names at the top level only, so a new `pkg/AGENTS.md` written by a
  command passed before. A changed-path read that fails records
  `Unclassified`. Each clean implement and correct runs one more `git
  diff-tree`.
- Behavior on upgrade: a Codex run with a completed turn, no
  `turn.failed` and exit code 0 is clean even when its stream holds an
  `error` event, which Codex emits for an error it retries. Such a review
  recorded `Unclassified` before. A usage-limit message is still
  `RateLimited`.
- Behavior on upgrade: the Codex review argv gains `--strict-config`,
  `--disable multi_agent`, `--disable goals`, `--disable memories`,
  `--disable image_generation`, `-c agents.enabled=false`, `-c
  web_search="disabled"` and `-c
  tools.experimental_request_user_input.enabled=false`. Probe E1 ran
  them in the editing argv; the review argv has since run in probe E7's
  live Codex reviews (2026-12-08).
- Behavior on upgrade: the Codex home no longer refuses a
  `codex/config.toml`, where a Codex editing launch writes its
  permission profile. A review never loads it, since its argv keeps
  `--ignore-user-config`. The global `AGENTS.md`, `AGENTS.override.md`
  and `skills` stay refused.
- On-disk format: `Finished` may hold the outcome `ProtectedPathChanged`
  with its `paths`. Such a `Finished` needs log format 5; every other
  `Finished` needs format 1, as before.

Bun 1.4.5. CI and the documented runtime move from Bun 1.3.6 to 1.4.5:
under 1.3.6 on Linux, a check with several commands could record a fast
command after one ended by SIGTERM as `Lost(RunHolderDied)`, because Bun
closed a dead holder's channel descriptor late, after its number was
reused (docs/dependency-intake.md, "Bun 1.4.5"). Run `tl check` under
Bun 1.4.5 or later on Linux.

`tl check` (dogfood-26, slice F of the shared session record plan).

- CLI: `tl check [--again] [--follow]` runs the configured checks on a
  fresh export of the session's current tree. It prints one JSON object,
  `{ opId, tree, outcome, commands }`, and exits 0 for every recorded
  outcome, `Failed` and `NotRun` included, with one exception: an output
  that could not be published is recorded as `NotRun(OutputUnpublished)`
  and then fails the command, with stdout empty and exit 1. A refusal
  prints nothing on stdout and exits 1. A check is refused while any
  check in the project log still runs, whichever session started it.
  `tl check waive --note <reason>` records a waiver for the current tree
  and prints `{ opId, tree, note }`. `tl await <opId>` on a check prints
  its `CheckEnded`, or `NotRun(Interrupted)` once nothing of the check is
  listed, and is refused with `ProcessListingUnreadable` when the process
  listing cannot be read. Without `--follow`, a check never reads a
  command's output while it runs. In this slice neither a check nor a
  waiver gated `review` or `session close --finished`; dogfood-27,
  above, adds the gates.
- Configuration: an optional `checks` block. `setup` is optional and has
  no name: an argv and `timeoutSeconds`. At least one command follows,
  each with a name, an argv, `timeoutSeconds` and an optional
  `stopOnFailure`; no command may be named `setup`. It is decoded
  strictly, and each refusal gives the path it refuses. It is not part of
  the target binding.
- On-disk format: five events of log format 5: `CheckIntended`,
  `CheckCommandStarted`, `CheckCommandRecorded`, `CheckEnded` and
  `CheckWaived`. The first of them appended, by the first `tl check` or
  `tl check waive`, raises a log at 1 to 4 to 5 in the same transaction,
  as the first `tl change` and the first `session open` since dogfood-24
  do. Each command's output is published as a state file,
  `<sessionId>.<opId>.check.<index>.output`. A command is sent to its
  holder only after its `CheckCommandStarted` is in the log.
- Status: `report.state.session.checks` shows `inProgress`, the running
  check with the tree it checks, of any session, as `tl check` refuses
  it, and the command running, absent between one command's record and
  the next one's start; `latest`, the latest check that ended,
  reads as interrupted (`NotRun(Interrupted)`) or was waived on the
  current tree; `satisfied`, the latest completed check or waiver there;
  and `listingFailed`, the reason the process listing could not be read
  when a check with no end needed it. When the listing shows a check
  gone, status reads the log again, and if the check started a new
  holder meanwhile it judges that holder, as `tl await` does, rather than
  report the check interrupted.
- Briefs: the implement and correct briefs open with "Progress", which
  asks the agent to post a numbered checklist as its first message and to
  post it again, ticked, at each milestone. The review and task review
  briefs say that a denied read is routing and a denied effect a stop.
  A reviewer that stops writes `Review incomplete: <reason>` before its
  final block. Such a review records `Unclassified`, no findings and no
  draft; the marker is read anywhere outside a fence or a quote, fences in
  list items and quotes included. A backtick line indented four or more
  columns is indented code and opens no fence. A patch holding a NUL is
  always a pointer in a brief. The brief's byte budget now renders the brief once
  and fills its patches in one pass, and an empty patch no longer counts
  toward it.
- Behavior: `correct` publishes the owner's findings copy only once its
  brief fits, so a `BriefTooLarge` refusal publishes nothing.

The accepted set, the back-up to a step's start, and logged changes shown
(dogfood-25, slice E of the shared session record plan).

- Behavior on upgrade: three commands now accept every tree that changes
  logged with `tl change` reached from the reviewed tree. They are
  `correct`, the re-review after an overrule, and `session close
  --finished`. A change logged after a review no longer refuses them with
  `TreeChanged`. A back-up to the step before the line's last attempt
  restores that attempt's start. So a change logged before a correction
  cut off by the usage limit survives the back-up `status` offers. Every
  other back-up restores its target's own tree, as before. A Codex review
  or task review whose stream reports "hit your usage limit" records
  `RateLimited` with no window. It recorded `Unclassified` before. Status
  offers the back-up, and no quota hold is written.
- On-disk format: `ReviewChecked` gains an optional `changes`. It lists the
  operations of the changes logged since the review. It is written only
  when the snapshot is not the reviewed tree. Such a `ReviewChecked` needs
  log format 5. It is the one event of an earlier format whose format a
  field raises. Without the field the event encodes as before and needs
  format 1.
- CLI: `session close --finished` prints the `SessionClosed` with one more
  key, `postReviewChanges`. Each entry holds a change's `opId`, `by`,
  `note`, `paths` and `patchDigest`. The list is empty when there is none.
  `status` shows the same list as `report.state.session.postReviewChanges`,
  and the same changes' trees as `report.state.session.postReviewTrees`,
  each with its `opId`, `from` and `to`. `report.changes` is unchanged. `review` and `correct` refuse with
  `ChangePatchChanged` when a logged change's patch no longer has its
  digest. They refuse with `ChangePatchUnreadable` when the patch is
  missing, unreadable, or not a regular file, such as a FIFO, which is
  never opened in a way that blocks. Both stop before batch I.
- Briefs: the review brief shows "Logged changes since the last review",
  since the open for a first review. The correction brief shows "Changes
  logged since the review". Each change shows who logged it, its note, its
  paths and its patch. A UTF-8 patch of up to 400 lines and 32 KiB is
  inline; any other patch is a pointer to the patch file. A brief is one
  argument of the client's command line, so it holds at most 131,071
  bytes. When the inline patches would take it past that, the largest are
  shown as pointers until it fits. When it does not fit even then,
  `review` and `correct` refuse with `BriefTooLarge` before batch I. The
  correction brief says of each change whether the corrected tree holds
  it, and asks the corrector to keep those, so after a back-up to the
  review the change is not kept. A tree holds a change when it is the tree
  the change produced, or
  a chain of logged changes from the reviewed tree through the change
  reaches it. The review brief says of each change whether the tree under
  review or the start of the agent's last step holds it. Of any other
  change both briefs say only that it is on no such chain. When the tree
  holds changes, the correction brief says the
  findings were made against the reviewed tree. The
  implement and correct briefs gain "Searching". The editing profile
  allows `rg`, bare and with arguments. The since-last brief asks the
  reviewer to report every ruling the tree does not yet satisfy.

The recorded client policy and the default schedule (dogfood-24, slice 2
of the client selection plan). `session open` records who implements,
corrects and reviews each round, and a review with no flags follows that
schedule.

- Behavior on upgrade: with no `clients` key in the configuration, a
  session opened after the upgrade follows the default schedule. Codex
  reviews first, on the whole tree. After a correction, Claude reviews the
  changes since the last review. After a passing review that is not the
  gate, Codex reviews the whole tree as the gate. So Claude reviews the
  rounds between. `"clients": { "reviewer": "codex" }` restores
  Codex for every round, on the whole tree. A session opened before the
  upgrade keeps the plain map `reviewer: codex`.
- On-disk format: `PolicyRecorded` joins log format 5, right after
  `SessionOpened` in the open batch, with the resolved policy and where
  each of its six settings came from (`default`, `configuration` or
  `flag`). So `session open` raises a log below 5 to 5.
- Configuration: an optional `clients` key, either `{ implementer?,
  corrector?, reviewer? }` or `{ implementer?, corrector?, review?: {
  first?, between?, gate?, betweenScope? } }`. `reviewer` and `review`
  together, an unknown key at either level, and, until Codex editing
  slice 2 (above), `codex` as implementer or corrector refuse the file;
  the reason gives the path.
- CLI: `session open` takes `--implementer`, `--corrector`, `--reviewer`,
  `--first-reviewer`, `--between-reviewer`, `--gate-reviewer` and
  `--between-scope`, each over the configuration for this session.
  `--reviewer` with one of the three reviewer flags, `codex` for an
  editing role (until Codex editing slice 2, above), and a flag of these
  commands whose value starts with `--` are usage errors (exit 2).
  `implement` and `correct` take `--client` and `--reason`: `--client
  codex` was refused with `NoEditingProfile` until slice 2, and a reason
  with no departure is refused with `NoDeparture`, each before anything
  is staged and keeping an armed waiver. `status` shows `policy`,
  `policySources` (absent for a session with none recorded) and
  `nextReview` on the open session.
  `next` shows the review line as `review (<client>, <scope>): <verdict>`
  when the schedule names a review, and `--json` adds `scheduled` to that
  line; it judges that review by the scheduled client's pin and hold. With
  no review scheduled the line is plain `review: <verdict>`, judged on
  Codex's pin, with no `scheduled` key.

A Claude reviewer, reviews scoped to the changes since the last review,
and the gate review at close (dogfood-23, slice 1 of the client
selection plan). Until dogfood-24 recorded a policy at `session open`,
every session followed the plain map `reviewer: codex`, under which a
review with no flags is Codex on the whole tree; a session with no
`PolicyRecorded` still does.

- On-disk format: three events join log format 5, with no further raise.
  `ClientChosen` records a review that departs from the schedule, with
  the client and scope scheduled, the ones chosen and the owner's
  reason; it is the first event of the review's batch I. `ReviewScoped`
  records every review's scope, `whole` or `since-last` with the last
  reviewed tree, right after the review's `Intended`; a review recorded
  before this change has none and was whole. `GateWaived` records a
  finished close that waived the gate, with its note. The Claude
  reviewer's settings are published as `claude-review-settings.json` in
  the state directory.
- CLI: `review` takes `--client claude|codex`, `--scope
  whole|since-last` and `--reason <text>`, each at most once. A client
  or scope other than the schedule's (the session's policy's; Codex,
  whole under the plain map) is a departure and
  needs `--reason`, and `--reason` with no departure is refused; both
  refusals, and `--scope since-last` before any usable review on the
  line, append nothing, take no grant and keep an armed waiver. The
  reason follows `tl change`'s note rules; a departure whose reason
  breaks them is refused as if it had none. `session close --finished`
  takes `--without-gate`, which needs a `--note` that follows the same
  rules; with any other close kind it is a usage error. With
  `--without-gate`, a `session close` flag given as `--note`'s value
  (`--note --attest`) is a missing note, a usage error, and so is the
  note `--without-gate` with any close kind. A close with no waiver keeps
  its note as before: `--abandoned --note --attest` records the note
  `--attest`.
- Behavior: a review passes when it succeeded, or asked for changes,
  recorded at least one finding and has every finding overruled. A gate
  review is a Codex review of the whole tree (since dogfood-24, a review
  of the whole tree by the policy's gate client); it stands while it passes
  and no usable correction follows it on the line. `close --finished`
  is refused with `GateReviewOwed` while no gate review stands, from the
  log alone and before any observation; `--without-gate` closes anyway
  and is refused with `NoGateOwed` while one stands. While the session
  awaits close and no gate stands, `review` runs as the gate review on
  the current tree, so a change logged after the passing review does not
  strand it; while a gate stands, `review` is refused with
  `NoReviewOwed` unless it re-reviews after an overrule, from the log
  alone and before the pin check, its `next` naming `tl session close
  --finished --attest`. A `since-last` brief's opening names that scope
  and keeps the paths changed since the base as context. `review --client
  claude` runs Claude Opus read-only, with Bash limited to read-only
  commands and the brief telling it to search with `rg`; its findings,
  draft and cost are recorded as Codex's are, and no rollout is. A
  `since-last` review's brief adds "Since the last review": both trees,
  the paths changed between them, the findings the last correction was
  given (or the last review's recorded findings) and the owner's rulings
  on them. `next` judges a review on the chosen client's pin and quota
  hold and names the gate review while the gate is owed; `status` shows
  a departure, reason included, on its attempt. Claude's editing profile
  now denies the client's outward tools (`Task`, `Skill`, `Workflow`,
  `SendMessage` and the rest slice 0's probe found), as the review
  profile does.

Drift against the session's current tree, and `tl change` (dogfood-22,
slice D of the shared session record plan).

- On-disk format: log format 5. A new event, `ChangeRecorded`, needs it,
  and so does a `SnapshotKept` whose point is the new `KeptAtChange`; a
  `SnapshotKept` at any other point still needs 2, and no other event's
  format changes. The first `tl change` raises a log at 1 to 4 to 5 in
  the append that records it, and a log at 5 cannot go back: a build that
  knows only 4 refuses it with `StoreVersionNewer`. A change's tree is
  kept on `refs/tarlatan/<sessionId>/<opId>/change`, and its patch is
  published as `<sessionId>.<opId>.change.patch` in the state directory.
- CLI: `tl change --by owner|coordinator --note <reason>` logs a hand
  edit made between steps, in `OpenNoAttempt` or after a usable attempt.
  Each flag is required once, and its value cannot be one of the flags
  `change` reads (`--by`, `--note`, `--follow`); any other note that
  begins with `--`, such as `--fix`, is kept. The
  note is 1 to 500 code points on one line with at least one that is
  not whitespace, and it is kept as given. It prints one `ChangeLogged` object (`opId`, `from`, `to`,
  `paths`) and never opens the shared ledger or resolves its directory.
  It refuses with `NothingChanged` when the worktree equals the current
  tree, and with `WrongState` from the log alone, before any worktree
  check, in any other state.
- Behavior: the session fold computes the current tree. `implement`,
  `review`, `correct`, `close --finished` and, where the current tree is
  defined and known, `back-up` refuse a worktree that differs from it
  with `Drift`. The refusal lists up to 50 differing paths with their
  status, appends nothing and expires no armed waiver. A current tree
  that was never kept refuses `implement`, `review`, `correct`, `close
  --finished` and `tl change` with `CurrentTreeUnknown`. `back-up` is
  the exception: with the current tree unknown it skips the drift
  comparison and runs when its target has a kept tree; it refuses with
  `NoKeptTree` only when the target has none. The remedies are `tl change` or putting
  the edit back by hand. `retry` never checks drift. `implement` now
  takes its start snapshot before admission, so a start tree the raw
  checks refuse is refused before any grant. Until slice E, a change
  logged after a review still leaves `correct` refused with
  `TreeChanged`; the same holds for a re-review and for `close
  --finished`.
- Status: `report.state.session.currentTree` and `report.changes`, the
  open session's logged changes with whether each patch is intact.
- Next: the line on what the verdicts presume now reads `judged
  presuming the lock and --attest, the snapshot checks undecided`. `next`
  takes no snapshot, so it no longer shows `SnapshotRefused`, `Drift` or
  `TreeChanged`.

`tl await` and the launcher record (dogfood-21, slice C of the
coordinator plumbing plan).

- On-disk format: a new event, `LauncherRecorded`, needs format 4; no
  other event's format changes. A step's batch I appends it right after
  `Intended`, and a task review's intent append right after
  `TaskReviewIntended`, so the first launch or task review under this
  release raises a log at 1, 2 or 3 to 4 inside the append that records
  its intent. It holds the pid of the `tl` process running the launch and
  its start in UTC epoch seconds, absent when the one listing taken for
  it gave none; a failed listing never fails the launch.
- Behavior: the process listing gains a `stat` column, and a listing
  rendered in UTC (`TZ=UTC0`) beside the local one `status` keeps using.
- CLI: `tl await [<opId>] [--timeout <seconds>]` waits, reading the log
  read-only, until an operation's end record is in the log, and prints
  its result as the launch prints it; it fails with a typed failure when
  the operation can no longer end on its own (its launcher is gone, the
  owner ended it, the listing keeps failing), when none or several are
  running, or at the timeout. A round under way is not interrupted by the
  timeout. `AttemptRecorded.cost` admits `CostUnrecorded`, which only
  `await` prints, for an end recorded before dogfood-20.

Each step's cost, recorded per model (dogfood-20, slice B of the
coordinator plumbing plan).

- On-disk format: the project log's known format is now 4. A new event,
  `StepCostRecorded`, needs format 4; no other event's format changes.
  The end of a step (batch F) or of a task review appends it. Since
  dogfood-21 the append that records a launch's or a task review's intent
  holds `LauncherRecorded`, which needs format 4 too, so the first launch
  or task review under this release raises a log at 1, 2 or 3 to 4 inside
  the append that records its intent, before it ends. v0.2.x, and any
  release that knows only 3, then refuses the log as newer
  (`StoreVersionNewer`, found 4),
  so it never misreads the new event. A target upgrades between
  sessions and does not go back.
- Behavior: each step and task review records its cost as its client
  reported it, read from the published raw file: Claude's last `result`
  (`dollars` and the per-model `modelUsage`, with how many results there
  were and whether the stream ended on the last), or Codex's
  `turn.completed` token counts summed over the turns, under each
  client's own field names. A missing or invalid field is left out and
  never fails the step; a raw file that cannot be read is recorded as
  `CostRawUnreadable`. The ledger's charges do not change.
- CLI: a step launch's `AttemptRecorded` gains `cost`. `status`'s report
  gains `costs`: the open session's attempts with their costs, and
  totals by client that count attempts with no cost record apart.
  `task status` shows each review's `cost`, in `--json` and on a `cost:`
  line of its text. `TaskReviewRecorded` as printed does not change.

The first slice of `tl task review` (dogfood-17): log format levels,
`task review` and `task status`.

- On-disk format: the project log's known format is now 3. Each event
  needs a format: 1 for the events v0.1.1 decodes, 2 for the v0.2
  events, 3 for the three task review events (`TaskReviewIntended`,
  `TaskReviewLaunched`, `TaskReviewRecorded`). An append raises the log
  to the highest format its batch needs, only when that is at least 2
  and above the log's version, inside its transaction; it never lowers
  one. A v0.2 event never raises a log at 2. As dogfood-17 landed, the
  log moved to 3 with the first task review, and v0.2.x then refused it
  as newer (`StoreVersionNewer`, found 3), so it never misread the new
  events. That cutoff is historical: since dogfood-21 the append that
  records a launch's or a task review's intent raises a log straight to
  4 (above), so with this release a log stays readable by v0.2.x only
  until its first launch or task review.
- CLI: `task review <task file> [--include <file>]...`. Codex reviews
  the task file in the read-only environment `review` uses, on the
  supervisor worktree, with or without a session open, under the
  project lock for the whole run. It needs neither a grant nor
  `--waive`, and the session's state stays as it was. The task and each
  include are resolved to absolute paths with every link followed,
  one component at a time in file system order, without opening
  anything, so a `..` after a regular file or a missing directory names
  no file. Each must be a regular file and is read once through a
  descriptor that never blocks on a FIFO. The copies, the brief, the
  raw output, the final message, the handoff, the findings draft and
  the rollout copy are published as `task-review.<opId>.*` in the state
  directory, each at mode 0600 whatever the umask, as are the staging
  files of the raw output and the final message. The record keeps the
  draft's digest, and always names the final message, empty when Codex
  wrote none. It never opens the shared ledger or prepares its
  directory, so a ledger that cannot be read, or a ledger directory
  that is gone, does not stop it. It
  refuses, before it creates any state, a path that is not a regular
  file (`NotARegularFile`), a configured Codex pin other than the
  verified one (`CodexPinUnverified`) and a state directory with no
  project log. It refuses, before anything is published or appended,
  an installed Codex other than the pin, a held restore, a failing
  worktree check, a non-quota hold, a missing reviewer login
  (`CodexLoginMissing`, without making the Codex home), a brief longer
  than one argument may be (`TaskReviewBriefTooLarge`, more than 131071
  bytes) and a brief holding a NUL (`TaskReviewBriefHasNul`). A Codex
  home that `review` would refuse, a link at `codex-home` or `codex/`
  among them, is refused with `CodexHomeRefused` before the login is
  checked. The intent records the worktree's HEAD and whether the
  worktree was clean, or the SHA-256 of its uncommitted changes (the
  tracked diff and each untracked file's name and contents' digest);
  the brief and `task status` then say "HEAD plus uncommitted changes".
  A failure to start Codex names the brief's copy in place of the
  brief, so stderr never quotes the task.
- The task-review brief's stop rule says that a tool's warning that it
  could not write a temporary or cache file, when the command still ran
  and printed its result, is not a denial: the reviewer notes it and
  continues. The first live task review stopped on macOS git's
  `xcrun_db` cache warning under Codex's read-only sandbox.
- CLI: `task status <task file> [--json]`, read-only like `status`: the
  path's reviews by digest, the current one first, each with its
  outcome, whether it is usable, its files and their integrity;
  incomplete reviews with their process group and start time; other
  paths with the same bytes; a missing file with its history, also when
  the path is a link whose target was deleted. Task paths are compared
  with letter case folded, so two spellings of one file share a
  history; on a case-sensitive volume, two files whose paths differ
  only in case share one too. Each recorded file is read through a descriptor that never
  blocks, so one replaced by a FIFO shows as changed. It reads only the
  configuration, the log and the files, never the shared ledger. With
  no project log it still shows the path and its current digest, or
  that the file is absent.
- CLI: `next` lists `task review <task file>` first, judged with
  Codex's pin.
- Task review's worktree record (dogfood-18a). The digest of a dirty
  worktree is now the SHA-256 of one JSON object:
  `{"diffSha256": <d>, "untracked": [[<path>, <description>], ...]}`.
  `<d>` is the lowercase hexadecimal SHA-256 of the bytes that the
  tracked diff printed, never decoded. The diff is
  `git diff --binary --no-renames --no-ext-diff --no-textconv --no-color <head>`
  with a final `--` argument, where `<head>` is the revision the
  worktree check returned. Each untracked path git listed is described
  in git's order as `file plain <sha256>`, `file executable <sha256>`,
  `link <sha256 of the link text>` or `other`. The digest differs from
  the first slice's for the same changes. A tracked diff with bytes that
  are not UTF-8 no longer refuses the review; a path that is not UTF-8
  still does.
- Task review refuses, before anything is published or appended, an
  untracked entry it cannot record (`UncommittedEntryUnreadable`, with
  the path relative to the worktree and `absent` or the reader's
  reason). It also refuses a HEAD that is no longer the checked
  revision after the observation's last read (`WorktreeHeadMoved`, with
  both revisions). `WorktreeClean` means `git status` printed nothing;
  neither record proves two reviewers saw the same files.
- The task-review brief holds the task's text exactly as decoded, with
  its trailing whitespace and final newlines. Only a task of zero bytes
  is shown as `(empty)`. The 131071-byte limit is measured on that
  brief. The other briefs do not change. A task file whose own bytes
  exceed that limit cannot fit any brief: it is refused with
  `TaskReviewBriefTooLarge` on the size `fstat` reports on its open
  descriptor, before any byte is read, so a task file whose size on the
  open descriptor already exceeds the limit is never read. A file within
  the limit is read. One that grows after that check is read whole, and
  refused only when the bytes read pass the limit; one that grows and
  stays within it is reviewed with the bytes read. Include files and
  `task status` read files of any size, as before.
- The task-review brief tells the reviewer that it reads the live
  worktree, and names the revision and whether the worktree was clean
  as what tarlatan observed when the review began, which the worktree
  may no longer match.

The second slice of `tl task review` (dogfood-18): task rulings,
`session open`'s task-review check, and what a denial means in every
brief.

- CLI: `task ruling add --task <task file> --text <text> [--supersedes
  <rulingId>] [--settles <opId>:<findingId>]...` records the owner's
  ruling on a task file by its path, with no session, with one open or
  with one awaiting a handoff, and never touches the session. Its ids
  are `T1`, `T2`, ... per path, the path resolved as `task review`
  resolves it and compared with letter case folded; each ruling keeps
  its spelling and the digest the file had then. Its only rules are the
  project lock and no held restore. It never opens the shared ledger or
  git's HOME. `--supersedes` must be a ruling of the same path that no
  later ruling superseded (`TaskRulingUnknown`,
  `TaskRulingSupersededAlready`). Each `--settles` must be a finding of
  a recorded task review of the path, at any digest
  (`TaskFindingNotRecorded`), split at the first `:`; each settled id is
  recorded once. `--task` and `--text` are required and `--supersedes`
  is optional. A missing `--task` or `--text`, any of the three given
  twice, empty or blank text, a malformed ruling id and a malformed
  reference are usage errors (status 2). Accepted text is kept exactly. A ruling is in force until a
  later ruling of its path supersedes it.
- On-disk format: two events of format 3, `TaskRulingAdded { rulingId,
  taskPath, taskSha256, text, supersedes, settles }` and
  `TaskReviewChecked { sessionId, taskPath, taskSha256, review, headNow,
  required, unsettled }`. A `RulingAdded` gains an optional
  `fromTaskRuling { taskPath, rulingId, taskSha256 }`; with it the event
  needs format 3, and without it, 2 as before, encoded with no
  `fromTaskRuling` key.
- Behavior: `session open` reads the task file once, resolved, with no
  size cap, and refuses one that is not a regular file
  (`NotARegularFile`). It copies the task rulings in force for the path
  into the session, after `SessionOpened` in the open batch, as `R1` to
  `Rn` with `fromTaskRuling`, so a later `ruling add` continues from
  `Rn+1` and every brief lists them. When the path has a task review or
  a task ruling, or a review is required, it appends `TaskReviewChecked`
  in the same batch: the latest usable review at the task's digest (a
  `Success`, or a `ChangesRequested` with decoded findings), the HEAD it
  was recorded at, the HEAD the session opens on and the review's
  findings no ruling in force settles. It prints those as lines on
  stderr; stdout is `SessionOpened` alone, as before. Otherwise the batch
  and the log's format are as before; task review alone no longer
  decides it, since from dogfood-21 on a launch's or a task review's
  intent raises the log to 4.
- Configuration: an optional `taskReview: { client, required }`, where
  `client` is only `codex` and both keys are required; absent, the
  reviewer is Codex and no review is required. With `required`, `session
  open` refuses a task with no usable review at its digest
  (`TaskNotReviewed`, status 1) before it publishes, keeps or appends
  anything. It is not part of the target binding. v0.2.x refuses a
  configuration naming it.
- The task-review brief lists the task path's rulings in force, each
  with its id, digest, settled ids and text, after the include files,
  under a heading that says they are not to be reopened, even when it
  lists none. The stop rule and the five questions now follow the
  rulings. It labels the include files as the drafter's material, which
  the reviewer checks before relying on it.
- The implement and correct briefs end with a "Denials" section: Bash
  runs only the named commands, a refused read or edit in the working
  directory goes to the file tools, a refused effect is quoted in the
  handoff and stops the agent, a tool's failed temporary or cache write
  is not a denial, and files to delete are listed for the coordinator.
  The review brief gains the task-review brief's stop rule just before
  "Your reply".
- CLI: `status` shows the open session's own `TaskReviewChecked`, as its
  open recorded it. `task status` lists the path's task rulings with
  their digest, `in force` or `superseded by T<n>`, settled ids, each
  as a JSON string, and text. `next` lists `task ruling add --task <task file>` after `task
  review`.

Quiet launches and `--follow` (dogfood-19, slice A of the coordinator
plumbing plan), with three follow-ups from dogfood-18.

- CLI: `implement`, `review`, `correct` and `task review` no longer
  print the client's output on stdout. On success stdout is one JSON
  document, the result, laid out as before; on a failure it is empty,
  with the failure on stderr and exit 1, and a usage error still exits
  2. The client's output still goes to the raw file, every byte kept.
- CLI: `--follow` on those four commands writes each line of the
  client's output to stderr as it arrives, a line that is not UTF-8
  shown as the same notice as before. It may stand anywhere among the
  command's flags, at most once; for `task review`, before, between or
  after the `--include <file>` pairs, the task file still the first
  word that is no flag. On any other command it was a usage error;
  since dogfood-26, above, `tl check` takes it too.
- CLI: once the operation's intent is in the log (`Intended`, or
  `TaskReviewIntended`), a launch writes one line on stderr, with or
  without `--follow`: `{"_tag":"Launching","opId":"<opId>"}`. A launch
  refused before that writes none.
- CLI: the printed `AttemptRecorded` gains `rawPath` and `handoffPath`,
  the published files its `ReportRecorded` lists. They appear in the
  printed result only; the log does not change.
  `TaskReviewRecorded` is printed as before.
- CLI: `next` with no project log, or no state directory, lists `task
  ruling add --task <task file>`, the command that can create the log,
  with whether the rules allow it, in text and in JSON (`NextStateMissing` gains
  `lines`). It still exits 0 and creates nothing.
- Behavior: `task ruling add` settles its target as `step-ended` does.
  With a binding recorded it runs on the recorded target, whose layout
  is checked, so a configuration naming another target, or a configured
  ledger directory whose parent cannot be searched, no longer stops it;
  with none it checks the configured layout and creates the log, as
  before.

The second slice of agent-run tests (dogfood-11): test commands in the
configuration, the profile, the launch and the briefs.

- Configuration: an optional `testCommands` list. Each entry has a
  `name`, an argv `command`, `files` patterns, `timeLimitSeconds` (1 to
  540), and optionally `env`, `maxFiles` (default 50) and
  `writablePaths` under the cache roots. A malformed entry refuses the
  whole configuration and the reason names it. Absent, the list is
  empty. Test commands are not part of the target binding.
- Behavior: with test commands, `implement` and `correct` refuse to
  launch, before admission and expiring armed waivers, for a program
  preflight does not find (`TestProgramMissing`), a refused
  `writablePaths` entry (`WritablePathRefused`), a missing or too old
  Node (`NodeUnusable`), a path where the agent may write or a
  worktree or grant inside tarlatan's root or the state directory, or a
  worktree under `/private/tmp/claude-`, where `tl-test` would not start
  (`TestLaunchPathRefused`), or a profile that would be refused
  (`ProfilePathUnsafe`, `TestCommandRefused`). Node's version is read
  only after Node's path has passed. Preflight resolves a relative
  `PATH` entry, such as `node_modules/.bin`, from the worktree; Node's
  lookup resolves one from tarlatan's working directory, and a Node
  found in the worktree is refused. Every containment check that refuses
  compares paths ignoring letter case, so `/Users/o/WT` lies in
  `/Users/o/wt`. Each check also compares the device and inode of the
  path and its parents, so `/System/Volumes/Data/Users/o/wt/bin/node`
  lies in `/Users/o/wt`. Device and inode are read and compared as exact
  64-bit integers, since two inodes past 2^53 are equal as numbers. The
  profile's own guard compares them too. A pattern may not begin with
  `/`, `-` or a wildcard after a leading `./`, and may not hold a brace,
  `!`, an extended glob or a `..` component; any other pattern that
  compiles, such as `test/[a+].ts`, is accepted. `git`, `curl` and `env`
  are refused as programs in any letter case, and with a trailing `/`
  or `/.`. A scratch level made by another user after the first
  reading is refused. A malformed `testCommands` entry is named in the
  refusal. Real paths are resolved
  with `lstat` and `readlink` alone, so a FIFO swapped into a granted
  cache directory cannot block the launch. After admission they make a temporary
  directory under `~/.tarlatan/scratch`, write `<stateDir>/tl-test.sh`,
  `<stateDir>/tl-test.json` and the kept copy
  `<stateDir>/<sessionId>.<opId>.tl-test.json`, publish the profile with
  the launcher's rule, `allowWrite` and extended `denyWrite`, and launch
  with `BASH_DEFAULT_TIMEOUT_MS=600000` and no `BASH_MAX_TIMEOUT_MS`. A
  file that cannot be made is `TestLaunchFilesFailed`, a failure. Once
  the step has settled, the temporary directory is removed with
  `/usr/bin/python3`'s `shutil.rmtree`. Its output is drained with no
  limit, so the interpreter is never signaled. A failed or skipped
  removal is a warning on stderr.
- Briefs: with test commands, the implement and correct briefs list each
  command, its patterns, limits and exact call, and the rules of a run.
  The review brief says every test claim in the handoff is unverified
  when the reviewed attempt's kept launch file exists; only its presence
  is read, so a record that cannot be read neither stops nor blocks the
  review.
- Without test commands, the profile, the argv, the environment and the
  briefs were byte for byte v0.2.1's in this slice, and nothing new is
  created or looked up; later slices, above, change the profile and the
  briefs of every launch. The project log, the ledger, the binding and
  the state files are unchanged.

The first slice of agent-run tests (v0.3.0's first tranche,
dogfood-10): `tl-test` on its own.

- Behavior: a new entry, `node <release>/src/facade/tl-test.ts
  <launch file> <name> <file>...`, runs one configured test command on
  the named files. It checks its arguments, runs the command without a
  shell in its own process group led by a holder, bounds the run by the
  command's time limit, kills every process left in the group at the
  end, prints the output's last 60 lines (at most 16 KiB, each prefixed
  `| `) and one result line last, and exits 0 to 6 for PASSED, FAILED,
  KILLED, TIMED OUT, REFUSED, DID NOT START and INTERRUPTED. In this
  slice nothing launched it and tests wrote its launch file by hand;
  dogfood-11, above, launches it.
- Behavior: control and format characters in the output's tail print
  as `?`, and the printed tail stays within 16 KiB. TIMED OUT needs the
  limit's SIGTERM to have been delivered. After its SIGKILL, `tl-test`
  waits up to two seconds for the holder's exit, and without it prints
  `KILLED (the run's group did not end after SIGKILL)`. An interruption
  during the second of cleanup after an exit gets the full five-second
  grace. A launch file that is not a regular file, or a command with an
  empty word, does not start.
- Behavior: the holder ignores every catchable signal that would end
  or stop it, except the fault signals SIGSEGV, SIGBUS, SIGFPE and
  SIGILL, so a command that signals its own group with any other cannot
  orphan the group. A fault signal sent to the group kills the holder,
  and the run ends as KILLED (the run's holder died before reporting).
  The time limit, the graces and the elapsed time use the monotonic
  clock. A launch with a file pattern picomatch cannot compile does not
  start. An exit above 128 shows the platform's signal name, such as
  SIGXCPU.
- Behavior: `tl-test` exits 74, result not delivered, when stdout
  refuses its text or has not taken the tail and the result line within
  30 seconds in all. An interruption that arrives before the result line
  is written, even while stdout is full, prints INTERRUPTED. A command
  that could not start, whose holder's exit is then never reported, is
  KILLED (the run's group did not end after SIGKILL). The command's fd 3
  is `/dev/null`, so it never holds the holder's report channel.
  Private-use glyphs in the tail print as they are.
- Formats: a launch file, JSON, `{ worktree, tmpDir, testCommands }`,
  read only by `tl-test`. The project log, the ledger, the target
  binding and the state files are unchanged, and so are the CLI and the
  configuration.
- Code: `tl-test`'s group module and holder are the only modules that
  may send a signal, and only to the holder's group, through a guard
  that refuses group ids 0, 1 and -1 and any id but the holder's pid.

`tl next` and qualified finding ids (dogfood-14).

- CLI: `next [--json]` prints where the session stands and which
  commands its rules allow now, as text: the session, the last attempt
  on the current line, the rounds used, the limit with grants and what
  remains, the awaited review's findings, the handoff and the findings
  draft when they exist, then one line per command, allowed or refused,
  judged presuming the lock, `--attest` and a passing snapshot. It is
  the first command whose default output is not JSON; `--json` prints
  the report through its schema and goes with `next` only. It reads
  what `status` reads, never takes the lock and writes nothing. It exits 0 when
  the report was produced, 1 under the failures `status` exits 1 for,
  and 2 on a usage error. In the text, a control or format character,
  or a line or paragraph separator, in a finding id, a severity or a
  path, or a lone UTF-16 surrogate, prints as `\u{` its code point in
  hexadecimal `}` (`\u{a}` for a line feed), and a backslash prints
  doubled, so two different finding ids never print alike, also as UTF-8
  bytes; `--json` keeps the values. A finding id made of anything but
  `A-Z a-z 0-9 . _ -`, such as `F"2"`, is marked as holding unprintable
  characters, and `next` offers no `overrule` argument for it: the owner
  takes the id from the findings file. The `overrule` line names the
  first such plain finding id, or the placeholder when there is none. The handoff and
  draft lines appear only for a regular file, and each state file is
  read and hashed once per run, with only its digest kept.
- CLI: `overrule [<reviewOpId>:]<findingId>`. A word holding `:` whose
  text before the first `:` is an operation id names that review's
  finding; any other word is a bare id, as before. While a correction is
  awaited, a qualified id naming another review is refused with
  `ReviewNotAwaited`, never beside a finding refusal; under a held
  restore `RestoreHeld` is listed with it, as for every command.
- Behavior: the findings draft heads each finding with its qualified
  id, after a review and after a back-up to a review, so the corrector's
  brief shows qualified ids too. The reviewer's brief and the recorded
  `FindingsRecorded` are unchanged.
- Output: `status` gains `report.awaitedFindings`, each with
  `qualifiedId`, `severity` and `overruled`; `report.state` is unchanged.
- Formats: the project log, the ledger, the target binding and the
  state files are unchanged; no event is added.

## 0.2.3 (2026-12-01)

A patch: `back-up` and `retry` work on a worktree with a large ignored
tree, and tarlatan never signals a process because of its output size
(dogfood-15, found in tarlatan's own dogfood-14).

- Formats: unchanged; so are the CLI and the configuration. A target
  may take this release between sessions, and 0.2.2 reads a 0.2.3 log
  as 0.2.3 does.
- Behavior: git, `ps` and the clients' `--version` reads start with
  `spawn` and read both pipes to their end. Before, Bun's `execFile`
  limited output to 1 MiB and sent SIGTERM to a child past it, so a
  restore whose ignored-file listing passed 1 MiB (a copied
  `node_modules`, `.spago`) was refused with `RestoreRefused`. git's
  output has no limit; `ps` and the version reads keep their first
  bytes up to their bound and report a typed failure past it, without
  signalling the child. These children stay in tarlatan's process group.

## 0.2.2 (2026-12-01)

A patch: a Claude step cut off by the client's usage limit is named, and
`status` says how to go on (dogfood-13, from Pinnule's report).

- Formats: unchanged; so are the CLI and the configuration. A target
  may take this release between sessions, and 0.2.1 reads a log 0.2.2
  wrote exactly as 0.2.2 does.
- Behavior: a Claude result with `is_error`, a 429 `rate_limit_error`
  and `usage_limit_reached` is `RateLimited`, with the windows the last
  `rate_limit_event` rejected, instead of `Unclassified`. While the
  session sits on such an attempt, `status` reports `rateLimited`: the
  attempt, its windows, and the `back-up <target> --note <reason>
  --attest` that restores its start and, without `--keep-count`,
  refunds the round. `retry` and the correction count are unchanged.
  The `api_error*` fields of a result decode when `null`, as ordinary
  results have them.

## 0.2.1 (2026-11-30)

A patch: the Codex login line tarlatan prints without double quotes
(dogfood-9b, from Waxwing's switch to 0.2.0).

- Formats: unchanged; so are the CLI and the configuration. A target
  may take this release between sessions.
- Behavior: when the reviewer's login is missing, `CodexLoginMissing`
  and `status`'s `codexLogin.command` give
  `codex -c cli_auth_credentials_store=file login`, in place of the
  quoted `-c 'cli_auth_credentials_store="file"'`. When the state
  directory's path is free of apostrophes, double quotes, backslashes
  and control characters, the line as JSON shows it can be pasted as
  shown; for any
  other path, take the decoded line from `status | jq -r
  .codexLogin.command`. The review argv is unchanged.

## 0.2.0 (2026-11-30)

Owner rulings that reach every brief, overrule and extra correction
rounds, snapshots kept by ref with retry and back-up, and a controlled
environment for the Codex reviewer (dogfood-6 to 9).

- Formats: the project log moves to format 2. A log at 1 opens and is
  read as before; the first event v0.1.1 cannot read (`FindingsRecorded`,
  `RulingAdded`, `FindingOverruled`, `RoundsGranted`, an `unconverged`
  `SessionClosed`, `SnapshotKept`, the retry and back-up request and
  result events, `ReviewRolloutRecorded` or `ReviewRolloutMissing`)
  raises it to 2 in that event's transaction, and v0.1.1 then refuses
  the log with `StoreVersionNewer`. In practice the first `session open`
  under v0.2.0 raises it. The ledger stays at format 1. Each session's
  kept trees are commits on refs under `refs/tarlatan/<sessionId>/`,
  removed by `session close --finished`. The state directory gains
  `codex-home/` (the reviewer's home and login) and, per review, a
  private copy of the Codex rollout.
- CLI: new commands `ruling add`, `overrule`, `rounds grant`,
  `retry` and `back-up`, and the close kind `session close
  --unconverged`. `review` may run again after an overrule on the same
  tree. `review` now refuses with `CodexPinUnverified` when the
  configured Codex pin is not `codex-cli 0.170.0`, with
  `CodexHomeRefused` when the reviewer's home is unsafe, and with
  `CodexLoginMissing`, which names the login command, until the owner
  has signed the reviewer in once. `status` gains the rulings, overrules,
  the correction limit, the session line, held restores, kept refs,
  back-up targets, each review's rollout, the reviewer's home and login,
  and the review profile.
- Configuration: unchanged in shape. A Codex pin other than
  `codex-cli 0.170.0` now refuses `review` only.
- Behavior: a usable review records its findings in the log, and every
  brief includes the session's rulings. A session opened under v0.1.x has
  no recorded findings and no kept trees, so `overrule`, `retry` and
  `back-up` refuse there; finish or close such a session before
  upgrading. The Codex reviewer runs with its own `HOME` and
  `CODEX_HOME` under the state directory, its own login (file storage),
  the model `gpt-6.2-sol` at `medium` effort, no user configuration, MCP
  servers or user skills, and no `CODEX_*` or `OPENAI_*` variables; the
  repository's skills reach it through `.agents/skills`.
- Upgrading a target: close any open session under v0.1.x, move the
  wrapper to the v0.2.0 release worktree, then sign the reviewer in once
  for that target's state directory with the command `status` prints in
  `codexLogin.command`.

## 0.1.1 (2026-11-25)

The store version check (dogfood-5 and 5b), so that a release refuses a
store written by a newer one instead of misreading it.

- Formats: both SQLite stores, the shared ledger and each project's
  log, hold a format version in SQLite's `PRAGMA user_version`. The
  format is unchanged and is version 1. A store at 0, written by
  v0.1.0, is stamped 1 by the first command that opens it; v0.1.0 never
  reads the field, so it keeps working on a stamped store.
- CLI: a store stamped higher than 1 fails every command that opens it
  with `StoreVersionNewer` (`path`, `found`, `known`), and a negative
  version with the store's own error. `status` gains `storeVersions`
  (`log`, and `ledger` when a ledger is read), the header values as
  read, and reports a newer or negative shared ledger as a finding
  without reading its rows, still exiting 0.
- Configuration: unchanged.
- Behavior: opening the project log now takes its write lock briefly,
  as opening the ledger already did. `status` reads each store's version
  and rows from one snapshot.

## 0.1.0 (2026-11-24, tag only)

The first release, tagged at 1c564bd so that Waxwing and durable-effect
can run a fixed tarlatan while its development continues.

- Formats: the project log, the shared ledger, the target binding and
  the state files as of the assisted cycle (slices A1 and A2) and the
  dogfood cycles 1 to 4. The ledger has no schema version.
- CLI: `worktree create`, `session open`, `implement`, `review`,
  `correct`, `reject`, `status`, `step-ended` and `session close`.
  Every command prints the client's event stream as well as its result.
- Configuration: `projectId`, `stateDir`, `ownerCheckout`,
  `supervisor`, `ledgerDir`, `attributeAllowance` (none, or Waxwing's
  line), `pins` and optional `checkCommands`.
- Behavior: no retry after an interrupted step; the reviewer sees the
  task but not the owner's findings files; only a review without
  findings allows `session close --finished`; pacing is not wired, so
  every launch needs `--waive`.
