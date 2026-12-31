# How tarlatan works

Read the [README](../README.md) first. This page shows how the pieces fit, with diagrams, so you can follow the design before reading the code.

## Status

Tarlatan is an assisted supervisor: the owner starts and approves each tranche, and tarlatan enforces the loop inside it. The spec of record is this page, [the changelog](../CHANGELOG.md), and the decisions notes in `docs/plans/` (files named `<date>-<subject>-decisions.md`, such as [the note of 2026-12-25](plans/2026-12-25-dogfood-41-decisions.md)). On 2026-12-25 this page, the changelog, and the decisions notes replaced [the design](plans/2026-11-14-agent-supervisor-design.md) the owner approved on 2026-11-15.

The code runs the assisted cycle. The owner opens a session on a task file; Claude implements, Codex reviews first and at the gate with Claude reviewing the rounds between, and Claude may correct twice. Every implement, review, and correct launch passes through the usage ledger and the hold rules. Tarlatan itself never commits to a branch: work lands through commits the coordinator makes, and the owner approves each push, with one standing exception for hosted checks ("The loop" in [Coordinating a session](coordinating.md#the-loop)). Admission does not read usage, so every implement, review, and correct launch needs a waiver; a task review takes neither a grant nor a waiver. Pacing and unattended operation are parked (owner decision of 2026-12-25; "Someday" in [the backlog](backlog.md), which also lists the planned work). Where a section below describes a part of the design that is not built, that section says so.

## One tranche

The owner names each tranche, a unit of work, in a task file. The diagram follows the default roles. Claude implements and corrects. Codex reviews first and at the gate, while Claude reviews the rounds between. The configuration's `clients` key and `session open`'s flags choose which client fills each role; "Choosing a client" below has the schedule.

```mermaid
sequenceDiagram
    autonumber
    actor Owner
    participant F as Tarlatan
    participant L as Event log
    participant C as Implementer and corrector<br/>(default: fresh claude -p)
    participant R as Reviewer<br/>(default: fresh codex exec, read-only, first and at the gate;<br/>fresh claude -p between)

    Owner->>F: session open (tranche, task file)
    F->>L: SessionOpened, Approved (tranche, revision)

    Note over F,C: Step 1, implement
    F->>F: launch attempt, admitted by a waiver
    F->>L: Intended
    F->>C: spawn in a new process group
    F->>L: Launched
    C-->>F: exit
    F->>F: keep the end tree, then the protected-path check
    F->>L: Finished (outcome class)

    loop until the review passes, or the correction limit (default 2) is reached
        Note over F,R: Review
        F->>F: launch attempt, admitted by a waiver
        F->>L: Intended
        F->>R: spawn in a new process group
        F->>L: Launched
        R-->>F: exit
        F->>L: Finished (success or changesRequested)
        opt review asks for changes and rounds remain
            Note over F,C: Correction
            F->>F: launch attempt, admitted by a waiver
            F->>L: Intended
            F->>C: spawn, fresh process
            F->>L: Launched
            C-->>F: exit
            F->>F: keep the end tree, then the protected-path check
            F->>L: Finished
        end
    end

    Owner->>F: session close
    F->>L: SessionClosed (finished, unconverged, abandoned, or interrupted)
    Note over F,L: No step runs until the owner opens the next session.
```

Points the diagram compresses:

- Every step is a fresh process. There is no `--resume` and no `--continue`. The step works from its brief, on the session's current tree. The brief holds the recorded task with the owner's rulings. Depending on the step, the brief also holds the previous step's handoff, the findings to correct, the changes logged by hand, or the results of `tl check`.
- An implementer or corrector that stops before the task is done writes `Work incomplete: <reason>` on its own line in the final handoff. A reason must contain text, and markers inside fenced or indented code or quotes are ignored. An editor that finished its edits but could not run a check or a test says so in the handoff and does not write the marker. A clean editing run with this marker is `Unclassified` after the protected-path check. A protected-path violation takes precedence, client failures retain their outcomes, and deletions are recorded for clean editing runs even when the marker is present. An unusable edit refuses review and correction. The handoff holds the reason, and the existing recovery commands apply.
- No step commits to a branch, and neither does tarlatan. A step's work stays uncommitted in the worktree, and its end tree is kept on a ref under `refs/tarlatan/`. The work lands through commits the coordinator makes, and the owner approves each push, with the one standing exception for hosted checks.
- If the review still asks for changes after the session's last allowed correction (2 by default), `correct` is refused with `CorrectionsExhausted`. Since v0.2.0 the owner can add rounds with `rounds grant <n> --note <reason>`, and `session close --unconverged` ends a session that will not converge.
- Agents never work in the owner's checkout. Implement and correct steps run in a linked worktree that tarlatan owns, on its own branch. A newly created worktree gets the branch `tarlatan/<name>`; an existing worktree keeps the branch recorded when it was created, which may use the project's previous prefix. Reviews run in the same worktree, after tarlatan has taken and kept a snapshot of it, and the snapshot's tree is the one under review. The owner's edits and commits in their own checkout never enter a step, and a tranche's work reaches the owner's branch only through git commands the owner or the coordinator runs.
- Every launch of a step also takes a grant in the shared usage ledger before `Intended`, and the grant is charged after `Finished` (see "The usage ledger" below).
- The batch that records a step's end also records what the step cost, as its client reported it (`StepCostRecorded`, since dogfood-20): Claude's dollars and tokens per model from its last result, or Codex's token counts summed over its turns, read from the published raw file. A task review records its cost the same way. `status` shows each attempt's cost and the session's totals by client, and `task status` each task review's.
- The batch that records a step's intent also records the `tl` process that runs it (`LauncherRecorded`, since dogfood-21), which `tl await` checks while it waits for the step's end.
- With test commands configured, the implement and correct briefs list each command with its patterns, its limits and the exact `tl-test` call. A command with an `example` shows it after the call, as `e.g. <launcher> <name> <example>`; the example passed `tl-test`'s argument check for its command when the configuration was decoded, which proves only that `tl-test` accepts its text. The run rules tell the agent that `tl-test`'s REFUSED result concerns its arguments and is no denial. The agent reads the reason, fixes the arguments and runs again. The brief's rule to quote a refusal and stop is for the sandbox's refusals. When `tl-test` refuses a file that matches none of the command's patterns (`no-pattern-match`), it prints one line naming that command's patterns before its result line. The result line stays last and unchanged, with exit 4. Every other refusal prints as before. The launch file does not hold the example, so `tl-test` does not know it.
- A test command's `passAs` says how `tl-test` hands the checked files to the runner (dogfood-36). `"files"`, the default, passes them as named. `"package"` passes the directory of each instead, written `./<dir>`, or `.` for a file at the worktree's root, once per directory in the order first named, since `go test` given a `_test.go` file builds that file alone. The agent still names test files, and every check `tl-test` makes runs on them first, unchanged: the text checks, then each file on disk. `maxFiles` counts the files named. Then, for `"package"` only, a file whose directory holds `...`, a wildcard in a Go package path, is refused as `package-pattern`, and the runner does not start. The launch file and its kept copy hold each command's `passAs`, which the writer always writes, and `tl-test` reads it from there; a launch file without it does not decode, so `tl-test` does not start and never reads a missing form as `"files"`. A `"package"` command's line in the brief ends by saying that `tl-test` runs the package of each named file. Every other line is unchanged.
- A reviewer ends its reply with exactly one fenced code block tagged `json`, which holds its list of findings; an empty list requests no changes. Since dogfood-39 a final message with two or more such blocks is malformed, whatever they hold. The review is then recorded `Unclassified` with no findings and no draft. `status` and the stopped review's kept findings treat it as a block that does not decode. The handoff file still holds the whole message. A block with another info string, or a `json` fence inside another block, does not count; a block left open at the end of the message does. Before dogfood-39 only the last block was read, so findings followed by a second block holding `[]` recorded a passing review.
- A reviewer that stops before its review is done writes `Review incomplete: <reason>` outside any fence or quote, and the review is recorded `Unclassified` with no findings and no draft (dogfood-26). When the review's final message holds the marker on its own line, outside fences and quotes, the launch prints one line on stderr after its result, whatever else made the review unusable, such as a malformed stream line or a findings block that does not decode (the owner's ruling R5). The line holds the reason's first 300 characters, each control character written as an escape such as `\u{1b}` and each backslash doubled, and how to complete the review. For a session review that is `tl back-up <target> --note <reason> --attest`, to the step before the review, which restores the state before it. A back-up refunds only the corrections it supersedes, and this one supersedes none, so the correction count stays as it was. Then run the checks the reviewer could not and record them with `tl check`, or `tl check waive --note <reason>`, and run `tl review --waive --attest`. For a task review, run the checks, write their results to a file, and rerun `tl task review <task> --include <file>`. The line follows the marker alone, whatever the outcome (the owner's ruling R8): a review that a crash, a signal, a usage limit or max turns recorded `Crashed`, `RateLimited` or `MaxTurns` keeps that outcome and still gets the line, and a run with no final message gets none. `status` shows the same reason and recovery as `incompleteReview` while the open session's line stands on that review, whatever unusable outcome it was recorded, its handoff is still at its recorded digest and its findings block decodes. It judges from the handoff alone, since the log keeps no exit code, and it shows none after a later review or a back-up, with no session open, or when the handoff is missing or changed. No event records the line; the recorded outcome is kept (`Unclassified` for a review the marker alone stopped), and a distinct outcome is a v0.4 candidate. Until then, by the owner's ruling R3, a stopped review's findings are kept: when the line is printed and the findings block decodes with at least one finding, the launch writes them, in the findings draft's format and at mode 0600, to `<stateDir>/<sessionId>.<opId>.incomplete-findings.md`, or `<stateDir>/task-review.<opId>.incomplete-findings.md` for a task review. The line on stderr names that file, or says the review left no findings, as it does for a block that does not decode or is missing. `status`'s `incompleteReview` names it as `findingsFile`, from the same handoff, and only while lstat finds a regular file at that path, so a link or a missing file names none. The session's findings draft is never written or replaced, and the log is unchanged. A task review so stopped publishes no draft of its own either; its record keeps no findings. Since v0.3.4, a session review stopped this way can be corrected from what it reported. `tl correct --findings <file> --waive --attest` runs after a review whose outcome is unusable when its recorded handoff, at its recorded digest, holds the marker outside fences and quotes and a findings block with at least one finding. The owner still gives the file, usually the kept file after deleting the findings not to correct; tarlatan never passes it on by itself. Batch I is the usual one; its `ReviewChecked` and `HandoffApproved` hold the stopped review's op. The correction counts against the limit. The corrector's brief says the review stopped before it finished verifying, with the reason's first 300 characters. Without the marker `correct` is refused with `WrongState`, as before. With the marker but no finding it is refused with `NoFindingsToCorrect`, which gives the back-up. When findings were kept, the launch's line and `status` offer two recoveries: the `correct` command with the kept file, then the back-up. `status` offers the `correct` command only while lstat finds a regular file there. The schedule is unchanged: the stopped review never counts as the last review, so the next is the between review when an earlier review was usable and the first review when none was, and a stopped gate is still owed.
- A task fact a reviewer cannot verify with the commands it is allowed is not a reason to stop. Every reviewer names such a fact in its reply, as a finding if it matters, and continues: Claude's and Codex's in a session review, and the task reviewer (the owner's ruling R7 of 2026-12-09). Pinnule reported a Claude review that stopped incomplete because it could not verify a fact its allowed commands cannot check.
- The records named in the diagram, from SessionOpened to SessionClosed, are events in the project's append-only log in SQLite. State is a fold over that log. After a crash or restart, tarlatan reads the log and continues from the last step it recorded. The log and the usage ledger each record their format version in the SQLite header, and a release refuses a store that a newer release has stamped instead of misreading it.
- Since dogfood-38 every writer of the log or the ledger sets `synchronous=FULL`, `fullfsync=ON` and `checkpoint_fullfsync=ON`, and reads each back. A writer whose settings do not read back as set refuses to open. SQLite's documentation says FULL syncs the WAL on every commit, and that the two `fullfsync` settings select `F_FULLFSYNC` on systems that support it. Whether Apple's SQLite build issues `F_FULLFSYNC` on every commit is not verified; it is an open question, recorded in the [Runtime README](../src/runtime/README.md). A state file that a record refers to (a brief, a handoff, the raw output) is written to a temporary file and flushed. It is then renamed, and its directory is flushed before that record is appended. On macOS each of those flushes is `fcntl(fd, F_FULLFSYNC)`, since `fsync` there does not flush the drive's cache. If the file system refuses it, the flush falls back to `fsync`, the durability before dogfood-38, and the first fallback in a process says so in one line on stderr. On other platforms the flush is `fsync`, as before. The target binding and the `tl-test` launcher are flushed the same way. The [Runtime README](../src/runtime/README.md) has the rule in full.
- One session is open at a time, so the next tranche starts only after the previous one's session has closed. The design's review queue, which would let a pre-approved tranche be implemented while the one below it waits for review, is written, but no command calls it.

## Hand edits between steps

Since dogfood-22 an edit the owner or the coordinator makes by hand between steps is either logged or refused.

The session has a current tree. It starts as the tree the session opened on. A usable implementation or correction moves it to its end tree. A logged change moves it to the change's tree, and a completed restore to the tree it put back.

`implement`, `review`, `correct` and `session close --finished` snapshot the worktree first. A fresh `back-up` does too, but only in `OpenNoAttempt` or after a usable attempt (`AwaitingHandoff`), and only when the current tree is known. A `back-up` from an unusable or rejected attempt, or one rerun while a back-up is held, takes no such snapshot and does not check for drift. `retry` never checks for drift. When the snapshot differs from the current tree, the command refuses with `Drift`, which lists the differing paths.

There are two remedies. One is to log the edit with `tl change --by owner|coordinator --note <reason>`. The change's tree is kept and its patch published, and that tree becomes the current tree. The other is to put the edit back by hand.

Since dogfood-56 you can also record that a logged change fixes findings: `tl change --by <who> --note <reason> --settles <reviewOpId>:<findingId> --evidence <text>`, with one `--settles` for each finding and one `--evidence` for all of them. The open session's ledger must list the finding once, and the finding may not be overruled. The change must include the path the finding records, or a path under it if it is a directory. Deletions and changes of mode count. The change may not return to the tree that the finding's review was given. Tarlatan appends one `FindingSettled` per finding after the change's `ChangeRecorded`, and raises the log to format 6.

From the log alone, tarlatan computes the change list of each tree, which is the list of logged changes that the tree includes. When the session returns to an earlier tree, tarlatan uses the last list of that tree, and adds the new change if a logged change made the return. After a back-up or a retry, it uses the last list of the restored tree, or an empty list if there is none.

A settlement has lapsed when its change is not in the current change list. Otherwise the settlement is in force when a review covers the change, and awaits a review when none does. A covering review is usable and on the current line. Tarlatan launched it on the current tree, with the change in the list, and kept the same tree when the review ended. Even with a covering review, the settlement awaits a review in four cases: the current tree is the one the finding was raised against, an edit is running or interrupted, a restore is held, or the last attempt was an edit that ended unusable. After a later edit that makes a new tree, the settlement needs a review again. If the session returns to a tree that a covering review was given, the settlement is in force again at once.

Since dogfood-57 tarlatan can also give the reason a review did not count for an awaiting settlement. The reason concerns one review: the last usable review on the current line that tarlatan launched after it logged the change. Tarlatan chooses that review by log order alone. The reason is the first of these that is true:

- the review was given a different tree from the current one;
- tarlatan did not keep the tree at the end of the review;
- the tree at the end of the review is not the tree it was given;
- the worktree may differ from the current tree, because an implementation or a correction is running, was interrupted, or ended unusable, or because a restore is pending.

Tarlatan gives no reason when there is no such review, when the log does not have the tree the review was given, or when none of the four is true. When a back-up took a review off the current line, or a review ended unusable, tarlatan does not say why that review did not count.

`next` and `tl account` print the reason in their text, after "awaits a review", and `tl account` prints it after "awaiting a review" too. The text gives the review's id for the first three reasons. In the JSON of `status`, `next`, and `tl account` the reason is the key `notCounted`, in the settlement's state and in the ledger's `awaitingSettlement`. Its value is a tagged value with the review's id: `ReviewGivenOtherTree`, `ReviewEndNotKept`, `ReviewEndMoved`, or `WorktreeUntrusted`. The key is absent when there is no reason, and the output is then as before. The code that decides whether a review covers a change also compares the current tree, the tree the review was given, and the tree at its end, and checks whether the worktree may differ from the current tree. The reason therefore never contradicts the settlement's state.

Tarlatan lists a settlement in the brief of a review or a correction, under its change, when the brief's tree includes the change and the finding is not overruled. The entry gives the finding's qualified id and summary, then the evidence. In a review's brief, tarlatan also asks the reviewer to check the fix, and to raise a finding if the fix is wrong. Tarlatan first replaces patches with pointers and never shortens a settlement, so it refuses a brief that is still too long with `BriefTooLarge`.

A current tree that was never kept, such as the end of an attempt whose end snapshot failed, refuses those commands with `CurrentTreeUnknown`. `back-up` is the one of them it does not refuse. With `session close --abandoned`, it is the way out.

Two limits stay. The quiescence limit: an edit made while a step runs joins that step's end tree and is not logged. The restore limit: an edit made after an unusable or rejected attempt is discarded without a log entry by the `back-up` the owner attests, and one made after an interrupted attempt by the `retry` the owner attests. An edit to an ignored path is never drift and is never logged.

`correct` runs in two states: a review that asked for changes awaits its handoff, or, since v0.3.4, a review whose reviewer stopped it with findings does (see the incomplete review above). After a stopped review no change can be logged, so the accepted set is the stopped review's tree alone.

Since dogfood-40a the findings file `correct --findings <file>` takes is a contract, so the log can tell which findings a correction answered and what else the owner asked. The file is the line `# Findings`, with only blank lines before it. Then come one section per finding the correction answers and at most one section headed exactly `## Owner's notes`, of free text, first or last, never between two sections. Each finding section's heading line must equal, byte for byte, the heading the findings draft renders for a finding of the review being corrected: one its `FindingsRecorded` holds, or after a stopped review one its handoff reported at its recorded digest, never the editable kept file. Ids and severities are never parsed, only compared. So a heading with a changed severity, another review's id or an id the owner made up, such as `coordinator:C1`, matches nothing, and a heading two of the review's findings render alike is refused, since it cannot say which one it answers. Each finding may appear once, its body is free, and the file needs at least one finding section. Lines end with LF: a line that holds a carriage return is refused, wherever it is, whether the CR ends the line (CRLF) or stands inside it, since Markdown reads a lone CR as a line end. So a finding whose id or severity holds a CR cannot be named. Every line that begins `## ` is a heading, so the draft writes a body line that begins with `#`, after up to three spaces, with a backslash before the `#`, and ends a summary's lines with LF even when the reviewer wrote CRLF. Headings are compared as the draft is published, in UTF-8, so a lone surrogate in an id is U+FFFD on both sides. Any other file is refused before launch with `FindingsFileMalformed`. Its reason gives the first violation in file order, with its line. Every refusal `correct` gave before reading the file comes first, then `FindingsFileUnreadable` for a missing file or one that is not UTF-8, then the shape. Like `FindingsFileUnreadable`, the refusal publishes and appends nothing and expires an armed waiver. The corrector's brief shows the file as given, with the notes under their heading. `HandoffApproved` records the SHA-256 of the bytes given. [Coordinating](coordinating.md) says how to write the file.

Since dogfood-25, three commands accept more than the reviewed tree: `correct`, the re-review after an overrule or a settlement, and `session close --finished`. They accept the accepted set. The set starts with the tree the review was given. A logged change whose starting tree is in the set adds its resulting tree. The order the changes were logged in does not matter. A snapshot outside the set is refused with `TreeChanged`. Drift is still judged apart. The gate review owed after a passing review runs on the current tree, whatever the set (see below). When one of the three commands runs on a tree other than the reviewed one, its `ReviewChecked` lists the changes logged since the review.

The review brief shows the changes logged since the last review. The correction brief shows the changes logged since its review. Each change comes with who logged it, its note, its paths and its patch. A patch of up to 400 lines and 32 KiB is shown inline; a longer or larger one is shown as a pointer to the patch file. The correction brief also says of each change whether the tree being corrected holds it: the tree is the one the change produced, or a chain of logged changes from the reviewed tree through the change reaches it. It asks the corrector to keep those, so after a back-up to the review the changes are listed as history and not kept. The review brief says of each change whether the tree under review holds it, or else whether the tree the agent's last step started from does. Of any other change both briefs say only that it is on no such chain. `session close --finished` prints the changes as `postReviewChanges`. `status` shows them in the session's state.

Since dogfood-37 both briefs, for either client and either review scope, also list every change of the session logged before that window, under "Changes logged earlier in this session", after the changes section. A change the coordinator logged before the first review therefore reaches every later correction and review as well as the first. Each entry gives the change's header line, then, for each path the change wrote, whether the brief's tree has at that path what the change wrote, then the pointer to its patch. The tree is the one under review, or the snapshot the correction corrects. The comparison is one `git diff-tree` from the change's tree to that tree per earlier change, run before batch I; a run that fails stops the command with `EarlierChangeUncompared`. Nothing is appended, and an armed waiver stays armed. The section says nothing about whether an edit was undone or why; it reports content at those paths only. `status`, `close --finished` and the `ReviewChecked` events keep the window as before.

A back-up to the step before the line's last attempt restores that attempt's start: the current tree when it launched. So a change logged before a correction that the usage limit cut off survives the back-up that status offers. Every other back-up restores its target's own tree, as before.

## Accounting for a session's diff

Since dogfood-40b1 `tl account [--session <id>] [--json]` says why each file in a session's diff changed. It accounts for the session named, or else the open session, or else the one closed last. It walks one chain of the session's kept trees in log order: the tree kept at open, each attempt's kept start and end, and each logged change's kept tree. Each row is the difference between two consecutive trees, labeled by what made the later one: present at open (the base to the tree kept at open), the implementer, a correction with its round, a review that changed the tree, a logged change, or between steps, unlogged, where a link's start is not the tree the chain reached. A change of the exclude rules between two kept trees is a row too. For every path it lists each row that changed it, so a path changed and changed back shows both rows. It then checks that the rows compose to the diff from the base to the last tree the chain reached, path by path, by object id and mode.

An accepted back-up links the chain's tree before the request to the tree recorded in the request. Its row names the target, the owner's note, the keep-count decision and the request's and completion's positions. A retry, an unpaired, incomplete, unverified or refused back-up, a step the owner ended, an attempt still running, a start or end tree that was not kept, a change recorded from a tree that is not the chain's (as after a review that changed the tree), a tree git no longer has, a git read that failed or did not decode, a path that is not UTF-8 and a changed gitlink each stop the walk with a row that names it and where it is. The rows before it stand, the self-check is not run, and no git command runs after a read that stopped it. Git's private HOME is judged only when a link needs git; an unusable one stops the account at its first link as a failed read.

The account reads the log and git objects only. It does not lock the project, open the ledger or look at the worktree, and it writes nothing. Its git reads fetch nothing in a partial clone and ignore replacement refs, so a recorded tree reads as it was recorded. For an open session it says the worktree was not compared. Its header names what it cannot see: ignored and excluded files, whatever lies outside the snapshots, and a rename that changes only letter case on a case-insensitive file system. It prints Markdown, each path as a code span, or with `--json` the same account as JSON. It exits 0 when the self-check passed and every link was read, and 3 when the account is incomplete or inconsistent, still printed in full. [Coordinating](coordinating.md) says when to run it.

Since dogfood-40b2 the account also says what justified each row. For the implementer it gives the task's path and recorded digest, and the paths present at open as prior work. For a correction it gives the findings copy that its approval's digest names. It finds that copy by its bytes among the regular files in the state directory whose names hold `findings` and end `.md`, never by a file's name, so copies kept under older names are found too. A copy that keeps the findings file contract shows each finding the correction answered and each it left out, by qualified id and recorded severity, and the owner's notes verbatim. A finding's path is the one its review recorded, and an edited `File:` line is shown beside it. An answered finding reads "answered by correction N; not overruled; no settlement recorded", or shows its overrule with the ruling; none reads "open". When a finding has settlements, the account lists each with its state and leaves out "no settlement recorded". Each path the correction changed lists the answered findings that name it. A copy written before the contract is printed whole as free-form. After a review its reviewer stopped, the findings come from the review's handoff at its recorded digest, never from the editable copy, and a handoff that cannot be read is "handoff unreadable". For a logged change it gives the note and the findings the note names, shown beside those findings too, and the findings the change settles, with the evidence. Any other row reads "no justification recorded". A missing copy, an unreadable handoff and a candidate file that cannot be read make the account incomplete.

With `--to <commit id>` it also compares a landed commit with the session. The revision must be a full commit id, which git verifies names a commit, and it is printed in the output. Anything else is refused, including a branch, `HEAD` and an abbreviated id. Only that commit's own diff, from its first parent, is compared, path by path, with the session's diff by mode and object id. A path the commit changed that the session did not, or left otherwise, is "landed, not in the session". So the commits of others on a branch that moved are never blamed. With no verified final tree the comparison is not made, and the account is incomplete.

## Checking a tree

Since dogfood-26 `tl check` runs the target's configured checks on the session's current tree. The configuration's `checks` block holds an optional `setup` and at least one command. Each command has a name, an argv and a time limit in seconds, and may set `stopOnFailure`. The block is configuration. It is outside the target binding, so it can change between checks, and each check records the commands it ran.

`tl check` runs under the project lock after a usable attempt, with no held restore, a known current tree, a worktree that passes the startup check, a snapshot that passes the raw checks and no drift. It is refused while any check in the project log is still running, whichever session it belongs to, and when a check that ended `Passed` or `Failed` already covers the current tree, unless `--again` is given. A check that gave no result (`NotRun`) or a waiver does not count. Results are keyed by tree, so a back-up or a retry to a checked tree finds that check again.

A check with no `CheckEnded` is still running while its launcher, the `tl` that runs it, is listed by `tl await`'s rule, or while any process that is not a zombie is listed in the group of the last holder it started, with a start no earlier than the holder's, within the 2-second slack. Neither the lock nor the launcher alone is enough: a SIGKILL of `tl` releases the lock, and the command's group can outlive both `tl` and the holder. A listing that cannot be read refuses with `ProcessListingUnreadable`. A check nothing of which is listed reads as `NotRun(Interrupted)` and blocks nothing.

Under the project lock, the check records its intent and the `tl` process that runs it, and writes `{"_tag":"Launching","opId":"<opId>"}` on stderr, as a launch does. It removes every leftover `<state>/checks/<opId>` of a check that ended or reads as interrupted, then makes its own directory with its `tmp` and `tree` and exports the current tree with a temporary index into `tree` (no git directory, no ignored file, the worktree's own index untouched). It runs setup and then each command there. Each runs under the process-group holder `tl-test` uses, with its time limit and `tl-test`'s two graces, stdin at its end, `TMPDIR` in the check's own directory and the owner's environment without any `GIT_*` variable. The holder's pid and start are appended as `CheckCommandStarted` before the holder is sent its command, so no command runs whose group the log does not name. Each command's stdout and stderr go to one output file, published byte for byte as a state file with its SHA-256.

Each entry ends in one of six ways. `Exited` and `Signaled` give the command's own end. `TimedOut` is a command still running at its limit, and also one whose end the holder reports after the limit's SIGTERM was sent, whatever its exit (owner ruling R1). `NotStarted` is a command that could not start, such as a missing program. `Lost` is a holder that died, a group that survived its kill, or `tl` interrupted. `Skipped` is an entry after a lost one, after a failing `stopOnFailure` command or a failing setup, or after an output that could not be published; it runs nothing. The check ends `Passed` when setup, if any, and every command exited 0, `Failed` when setup passed and some command ended otherwise with none lost, and `NotRun` when the export failed, setup failed, a command was lost or an output could not be published. Then the check's directory is removed, unless a command was lost: its group may still be in the directory, so the next check removes it.

The check's `CheckEnded` records that outcome. A check reads as recorded, with one exception: a recorded `Failed` in which any command ended `TimedOut` reads `NotRun(TimedOut)`, whatever the other commands did, since that command reached its time limit without a verdict. `TimedOut` is a reason that is only read, never appended, as `Interrupted` is, so the log holds `Failed` for such a check as 0.3.4 did. A recorded `NotRun` keeps its own reason even when a command timed out, and a setup that timed out stays `NotRun(SetupFailed)`. Every command that prints or judges a check's outcome uses the read outcome.

`tl check` prints one JSON object with the operation, the tree, the read outcome and each command's own ending and duration, and exits 0 for every outcome, `Failed` and `NotRun` included. One exception: an output that could not be published is recorded as `NotRun(OutputUnpublished)` and then fails the command, with stdout empty and exit 1. A refusal prints nothing on stdout and exits 1. With `--follow`, each command's output also goes to stderr, line by line, decoded leniently, as it arrives.

A check whose `tl` died is still running while its launcher, or any process in the group its last holder led, is listed, so a new check is refused with `CheckStillRunning`. Once neither is listed, it reads as `NotRun(Interrupted)` in `status` and `tl await <opId>`, blocks nothing, and the next check removes its leftover directory before it exports. `status` shows the session's checks: the one in progress with the tree it checks, the latest on the current tree (an interrupted check included), and the latest completed check or waiver there. `tl check waive --note <reason>` records a waiver for the current tree when no completed check or waiver covers it.

### The check gates

With a `checks` block in the configuration, `review` and `session close --finished` need a completed check, one that reads `Passed` or `Failed`, or a waiver of the open session on the session's current tree. Without one they are refused with `CheckRequired` for that tree, from the log alone: before the settle step, any process listing, pin check or snapshot, and with nothing appended. A failing check refuses nothing; the reviewer reads its endings. A `NotRun`, a check whose command timed out (`NotRun(TimedOut)`), an interrupted check and a check still running do not count: they satisfy no gate, do not refuse `tl check` or `tl check waive` with `AlreadyChecked`, and stand in no brief, those 0.3.4 ended included. Neither does a check or waiver of another tree or another session. Results are keyed by tree, so a back-up or a retry to a checked tree is not checked again, and a changed `checks` block voids nothing. `review --waive` and `close --finished --without-gate` do not skip the gate; `tl check waive` is the one way past it. The refusal keeps an armed quota waiver, so the review after `tl check` launches with it. The gate is judged beside each command's other rules, so a review or a finished close that is refused for the session's state on an unchecked tree names `CheckRequired` too. The other close kinds are never gated, and without a `checks` block nothing is gated whatever the log holds. A session open when this release lands is not migrated: its next review, or its finished close, asks for `tl check`.

```json
"checks": {
  "setup": {
    "argv": ["sh", "-c", "cp -cR <owner checkout>/node_modules . && git init -q"],
    "timeoutSeconds": 300
  },
  "commands": [
    { "name": "docs", "argv": ["bun", "run", "docs"], "timeoutSeconds": 600 },
    { "name": "check", "argv": ["bun", "run", "check"], "timeoutSeconds": 900,
      "stopOnFailure": true },
    { "name": "test", "argv": ["bun", "run", "test"], "timeoutSeconds": 1800 }
  ]
}
```

Every session review brief then has a section "Checks on this tree". For a check it shows each command with its recorded argv and how it ended, then the last 120 lines of its output. The tail holds at most 8,192 bytes, is cut at the start on a character boundary, and is decoded leniently. For a waiver it shows the note. The review stops before it launches when an output file changed since its digest (`CheckOutputChanged`) or is missing (`CheckOutputUnreadable`). `session close --finished` prints the check on the final tree under `check`, and `next` lists `tl check` between `implement` and `review`.

## Choosing the reviewer and the gate

Since dogfood-23 a review can be run by Claude as well as Codex, on the whole tree or on the changes since the last review, and tarlatan holds a final gate review at close. Since dogfood-24 the session's recorded policy schedules each review ("Choosing a client" below); a session opened before then keeps the plain map `reviewer: codex`, so its `review` with no flags is Codex on the whole tree.

`review --client <client> --scope <scope> --reason <text>` departs from the schedule. A flag left out takes the schedule's value, so `--client codex` alone after a correction asks for Codex on the changes since the last review. Any client or scope other than the schedule's needs `--reason`, and a reason with no departure is refused, so a reason in the log always marks a departure. `--scope since-last` needs a usable review on the session's line to diff against. The departure is recorded first in the review's batch I as `ClientChosen`, with the schedule, the choice and the reason, and `status` shows it on the attempt. Every review records its scope as `ReviewScoped` right after its `Intended`.

Every Claude agent tarlatan launches names its model, Claude Opus 5.5 (`--model claude-opus-5-5`): the reviewer since dogfood-23, the implementer and the corrector since 0.3.8. Before 0.3.8 the editors ran the account's default model, which changed between two steps of one session. A `checks` or `testCommands` entry that runs `claude` is the owner's own command and names its own model; `claude --version`, the pin check, starts no agent.

The Claude reviewer is Claude Opus, launched with its own read-only settings. It may read the worktree and run read-only commands (`git diff`, `git log`, `git show`, `git diff-tree`, `git status`, `ls`, `cat`, `rg`, `wc`, `head`). Its sandbox denies writes to the worktree, to both git directories and to the protected names, and its permission rules allow no writing tool or writing command: the file-writing tools are denied, as are the web tools. So are the client's outward tools, such as subagents and schedules; the editing profile now denies them as well. Its final message holds the same findings block Codex's does, recorded the same way, and its cost comes from its stream. It is judged on Claude's pin and Claude's quota hold, by `next` as by the launch.

Since dogfood-33 the Codex reviewer, in a session review and in a task review, has one place it may write: a temporary directory made for the launch. Before that it could write nothing, the system temporary directory included, so a check that makes a temporary file, a zsh here-document or a tool that writes a cache could not run, and the review stopped incomplete. The review argv no longer passes `--sandbox read-only`. In its place, just before the model flags, come three `-c` arguments that define a permission profile inline, `tl-review`: every path readable, the Codex home (which holds the login) denied, the temporary directory writable, and no network. `--ignore-user-config` stays, so the review neither reads nor writes the `config.toml` a Codex editor leaves in the shared home. The probes of 2026-12-09 (`research/live/reviewer-tmpdir-probe-2026-12-09.md`) ran this profile on Codex 0.170.0 and 0.174.0: writes to the worktree, `AGENTS.md`, both git directories, `/tmp` and a sibling directory were denied, `apply_patch` was rejected, and the tool list was unchanged. The scratch directory is prepared as the editor's is, `<HOME>/.tarlatan/scratch`, and with `HOME` unset the review is refused with the editor's `TestLaunchPathRefused` ("HOME is unset"); nothing falls back to the system temporary directory. Before admission, or for a task review before its brief is published, the profile is checked against a stand-in path in the scratch directory. After admission a session review makes the directory `<sessionId>.<opId>.<unique>`, mode 0700. A task review makes `task-review.<opId>.<unique>` after its brief is published, before its intent is appended. The profile is checked again on the made directory, by device and inode, before Codex starts. The temporary directory must not lie in, or hold, the worktree, either git directory or the Codex home, by text in any letter case or by identity, so a link or a firmlink cannot alias one. A refusal is `ProfilePathUnsafe`, and no Codex starts. Codex gets `TMPDIR`, `TMP` and `TEMP` set to the directory, `TMPPREFIX` (zsh's here-documents) to `<tmp>/zsh`, `XDG_CACHE_HOME` to `<tmp>/cache`, `HOME` to `<tmp>/home`, `xcrun_db` to `<tmp>/xcrun_db`, and each name in the configuration's `reviewerCacheVariables` to `<tmp>/cache/<NAME>`, each overriding what tarlatan inherited. By the owner's ruling R2, `<tmp>/home` is made empty, mode 0700, before Codex starts and goes with the directory. It replaces the Codex home's `home/`, which the profile leaves read-only, after a live gate stopped when Vitest 5.1 could not write its API token under `$HOME/Library/Application Support/vitest`. `CODEX_HOME` is unchanged and stays denied. The Codex editor keeps the Codex home's `home/`. By the owner's ruling R4, `xcrun_db` moves the cache Xcode's tools (git or the `python3` shim) try to create under `/tmp`; the Claude reviewer and the editors do not get it. The brief's denial section names `$TMPDIR` as the one writable path. Temporary files and caches go under it. A refused write the reviewer makes anywhere else is a denial. One refused under `$TMPDIR` is a denial too: the reviewer stops and marks the review incomplete. Some things fail under the profile whatever the filesystem grants. A probe after Pinnule's third lost Codex gate (`research/live/reviewer-process-probe-2026-12-09.md`) found process listing (`ps`, `pgrep`, `top`) refused, and a here-document in a `sh` or `bash` script failing although `$TMPDIR` is writable; zsh's here-documents work. So the same rule, by the owner's ruling of 2026-12-09, tells the reviewer to run each check in the foreground, bounded where it can (for example `timeout 600 <command>`), and read its output, and never to start a check in the background to watch it. In a `sh` or `bash` script it writes a here-document's input to a file under `$TMPDIR` instead. A check that cannot finish or run for these reasons is reported in the reply, and the review continues: that is not a denial and not a stop. By the owner's ruling R6 the same holds when a command fails because a tool it runs was refused a write, a process list or a system service outside `$TMPDIR` (a cache, a shim, a token, `ps`): the reviewer reports that check as not runnable in the sandbox, with the error, and continues, since the owner's check runs the full suite. A write the reviewer itself aims outside `$TMPDIR`, or at a protected path, still stops the review. Diagnostics from git, `python3`, `xcrun`, `xcodebuild` or another Xcode tool, such as a cache file it could not create or a cache or fs-event warning, are harmless when the command succeeds; they are not a denial (R4). With a cold cache, `python3` under the profile also prints warnings from `xcodebuild` about fs events and its cache directory, yet exits 0. A task review's "Where you read" allows temporary files under `$TMPDIR` and nowhere else. The Claude reviewer is unchanged.

The directory is removed as `tl-test`'s is, whatever ended the command, once Codex never started or has exited: after a clean run, a failed preparation step, a failed start, or a failure after its exit was seen, even when the raw output then could not be written. While Codex may still be running (a failure after it started and before its exit was seen, or an Effect interruption), the command returns at once and leaves the directory in place, with one line on stderr naming it; Codex is detached and nothing signals it or waits for it. The same rule now holds for the Codex editor and for Claude with test commands. A terminal Ctrl-C ends `tl` without running this, so the directory is left silently; sweeping left directories is a roadmap item. If making the directory fails after `mkdtemp`, the empty directory is removed and the failure names it; a failed creation in a session review comes after admission, as for the editor, and a task review's appends nothing.

A since-last review's brief adds a section after the changed paths. It gives the last reviewed tree, the tree under review and the paths changed between them. It gives the findings in play with the owner's rulings on them, those of overrules outside the correction included (dogfood-55). It asks the reviewer to check that each finding is fixed or ruled on, then to review the changed paths and what they touch. Since dogfood-25 it also asks the reviewer to report, as a finding, each owner or coordinator ruling the brief gives that the tree does not yet satisfy, whether or not that ruling is about one of those findings. After a correction the findings are the file the corrector was given, read from its verified copy, so a finding the owner deleted is not checked; with no correction between, they are the last review's recorded findings.

A review passes when it succeeded, or asked for changes, recorded at least one finding and has every finding overruled during its correction. Since dogfood-55 `overrule <reviewOpId>:<findingId>` also takes any other finding of the open session's ledger, in any state in which `ruling add` runs: a finding a correction left out, one of a superseded or stopped review, or one of a review from before `FindingsRecorded`. Such an overrule appends `FindingOverruledElsewhere`, which raises the log to format 6. It changes what the ledger, the account and the briefs say of the finding. `change --settles` then refuses the finding, but no review passes on the overrule, and no gate, schedule or close rule counts it. After a back-up makes the finding's review the awaited one, `overrule` takes the finding again and appends `FindingOverruled`, which the rules count. Any other second overrule of one finding is refused with `FindingOverruledAlready`. A finding the ledger does not list is refused with `FindingNotListed`, and one of a review whose findings cannot be read with `FindingsUnreadable` and the ledger's reason. Since dogfood-56 `review` may also run after a review that asked for changes, and before its correction, when a settlement of one of that review's recorded findings awaits a review, whether or not the finding was overruled elsewhere. The schedule gives the between review on the between scope. No review passes on a settlement, and no gate or close rule counts one. A gate review is a review of the whole tree by the policy's gate client, Codex by default. It stands while it passes and no usable correction follows it on the session's line; a logged change, an overrule or a later review does not unseat it, and a back-up past it does. `session close --finished` is refused with `GateReviewOwed` until a gate review stands, judged from the log before any observation. While the session awaits close with no gate standing, `review` runs as the gate review on the current tree, so a change logged after the passing review does not strand it. While a gate stands, `review` is refused with `NoReviewOwed` unless it re-reviews after an overrule. `session close --finished --attest --without-gate --note <text>` closes with no gate standing and records `GateWaived` with the note; it is refused with `NoGateOwed` while a gate stands.

## Choosing a client

Since dogfood-24 each step's client is chosen at five levels, each over the one before it: the default schedule, the configuration's `clients` key, `session open`'s flags, a launch's `--client` and `--scope`, and the coordinator's departure, which needs `--reason`. `session open` records the result as `PolicyRecorded`, so the log alone decides who reviews next, and editing the configuration under an open session changes nothing. `status` shows the policy, where each setting came from, and the review owed next.

The default schedule: Claude implements and corrects. Codex reviews first, on the whole tree. After a correction, Claude reviews the changes since the last review. After a passing review that is not a gate review, Codex reviews the whole tree as the gate, and close waits for it. A correction after a review whose findings were all overruled is followed by a Claude review first, then the gate. `next` names the scheduled review on its line, for example `review (claude, since-last): allowed`, and judges it by that client's pin and holds.

The configuration takes either form:

```json
"clients": { "reviewer": "codex" }
```

```json
"clients": { "review": { "first": "codex", "between": "claude",
                         "gate": "codex", "betweenScope": "since-last" } }
```

The plain form `reviewer: X` puts X on every round, on the whole tree, so any passing review that follows this schedule is a gate review. A review that departs from it is not one: under `reviewer: codex`, a review run with `--client claude` is no gate review, whatever its scope. The exception is that `session open --reviewer X --between-scope since-last` keeps that scope for the rounds between; `"reviewer": "codex"` is how every session ran before dogfood-24. A key left out keeps the default. `implementer` and `corrector` take `claude` or `codex` ("Running with Codex alone" below). `session open --reviewer`, `--first-reviewer`, `--between-reviewer`, `--gate-reviewer`, `--between-scope`, `--implementer` and `--corrector` set the same fields for one session.

The coordinator departs from the schedule only for a reason that counts:

- the scheduled client is out of quota or near the end of a usage window;
- the findings in play are of a kind the other client has found and this one missed, such as concurrency, performance or proofs;
- a correction that only touched docs, which a lighter review can check;
- the owner asked.

Saving the scarce client on a first review or on the gate does not count. Those are the reviews the schedule gives Codex because it finds what Claude would miss.

`implement --client <client> --reason <text>` and `correct --client <client> --reason <text>` depart from the session's recorded implementer or corrector the same way: a client other than the policy's needs a reason that is a change note, a reason with no departure is refused, and the departure is recorded first in batch I as `ClientChosen`, with no scope.

## Running with Codex alone

Since Codex editing (v0.3.0) Codex can implement and correct, so a target can run on an account that has Codex and no Claude:

```json
"clients": { "implementer": "codex", "corrector": "codex", "reviewer": "codex" },
"pins": { "codex": "codex-cli 0.170.0" }
```

A pin is required only for a client some role uses, the task review counting as Codex's, so this configuration names no Claude pin. `status` then reads no `claude --version` and shows no Claude pin check. A Codex implement, review, or correct needs `--waive`, as Claude's do today.

A Codex implement or correct is refused with `CodexPinUnverified` unless the configured Codex pin and model are the pair the editing profile was verified on, `codex-cli 0.170.0` with `gpt-6.2-sol`, or a pair the owner accepted (see "Accepting a Codex version or model" below); `status` shows that check as `editingProfile`, beside the review profile's. It runs with the reviewer's own home (`<stateDir>/codex-home`), whose login it checks as a review does. Before admission tarlatan lists the start tree with its directories and checks every path the profile will bind. After admission it makes a temporary directory, `<HOME>/.tarlatan/scratch/<sessionId>.<opId>.<unique>`, mode 0700, with or without test commands. It writes the permission profile `tl` into `codex-home/codex/config.toml` and reads it back. The profile lets commands read anywhere, denies the Codex home, and lets them write the worktree and that directory. The nine protected names at the top level are read-only, present or not, and so is every protected path the start tree holds deeper down. There is no network. Codex keeps the `.git` pointer and the worktree's git directory read-only itself, and the common git directory lies outside every writable entry. The directory is `TMPDIR`, `TMP` and `TEMP` for Codex and for every command it runs, and since dogfood-52 `TMPPREFIX` is `<tmp>/zsh`, so a zsh here-document is written there and not to the denied `/tmp/zsh`. Since dogfood-33 it is removed whenever the client never started or has exited, a failed step included, and left in place, named in one line on stderr, while the client may still run (see the Codex reviewer's directory below). Test commands that name `writablePaths` refuse a Codex launch (`WritablePathsNeedClaude`), since the cache roots lie under a home Codex does not get.

The argv is `codex exec` with approvals off, the configured model (`gpt-6.2-sol` unless `models.codex` names another) at medium effort, `--strict-config`, `--ignore-rules`, no plugins, apps, hooks, agents, goals, memories, image generation, web search or user-input tool, and no `--sandbox` or `--ignore-user-config`, either of which would undo the profile. The brief tells Codex its commands run in a sandbox, to edit with `apply_patch`, search with `rg` and run the check commands as written. With test commands configured, it tells Codex to run tests only through `tl-test` and to keep reading a long test's output until its result line. Since dogfood-43b, without test commands configured, it says to run tests only through the check commands. The handoff is Codex's last message, its cost comes from the turns' usage, and its rollout is recorded as a review's is.

The end-of-step check judges an implement or correct, of either client, whose client verdict is `Success` and whose end snapshot was kept. It reads the paths changed between the step's start and end trees, and the ignored untracked files with a protected component. If a changed path holds a protected name at any depth, in any letter case, the attempt becomes `ProtectedPathChanged`, which is unusable. Any other client verdict stays as it is, and so does a `Success` whose end snapshot was not kept. If those paths cannot be read, the check warns and records `Unclassified`, which is also unusable. When both reads succeed, the changed paths and the ignored files, deleted paths of any name are recorded as `PathsDeleted`; `status` lists them and the next review's brief has a section "Deleted by the previous step".

The protected names are `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.claude`, `.codex`, `.agents`, `.mcp.json`, `.gitattributes` and `.gitmodules`. Three of them, `.claude`, `.codex` and `.agents`, are directories; the others, `.gitattributes` and `.gitmodules` among them, are files. `.agents` joined the list in v0.3.1, because Codex loads a repository's skills from `.agents/skills` (GitHub #4).

Claude's sandbox denies writes to each name at the top level. Its `Edit` rules deny each name at any depth, a directory's contents included. Codex's profile marks the top-level names read-only and lists an exact entry for each protected name the start tree holds deeper down. So Codex's sandbox does not cover a nested protected name that is absent from the start tree: a step can create `pkg/.agents/skills/s/SKILL.md` when the start tree has no `pkg/.agents`. A file created under a protected path the start tree already holds is inside that path's read-only entry. Claude's sandbox denies no nested name; there only the `Edit` rules apply, and a command run with the Bash tool can still write it. The end-of-step check described above catches such a path, under the same conditions: a kept end snapshot and a readable comparison. The check compares a link's text, never what it points to. A `.agents/skills` link left as it was passes, and one retargeted or replaced does not.

`next` judges a Codex implement or correct by Codex's pin and holds, and also refuses it with `CodexPinUnverified`, `WritablePathsNeedClaude`, `CodexHomeRefused` or `CodexLoginMissing` when the command would.

### Accepting a Codex version or model

Since v0.3.1 the configuration may name `acceptedPins`, the Codex versions the owner accepted besides the verified one. Each entry is `{ "client": "codex", "version": "codex-cli X.Y.Z", "note": "<why>" }`; absent, the list is empty. Since v0.3.2 the configuration may also name `models`, `{ "codex": "<model>" }`, the model every Codex launch passes to `-m`; absent or `{}`, it is the verified `gpt-6.2-sol`. An entry may then hold `model`, the model it accepts its version with; an entry without one accepts its version with the verified model only. A model is 1 to 100 ASCII letters, digits, `.`, `-` and `_`, starting with a letter or digit; the effort stays `medium`.

One function in Features, `codexPinTrust`, judges the configured pair, `pins.codex` and `models.codex`, against one profile's verified pair. The pair is `PinVerified` when both equal it. It is `PinAccepted`, with the entry's note, when an entry's version equals the pin exactly, letter case included, and its model, the verified one when it names none, equals the configured model. Otherwise it is `PinUnverified`, and a missing pin is always unverified. `review`, the task review (before its lock and again under it), a Codex `implement` or `correct`, and `next` all judge by it, and only `PinUnverified` refuses, with `CodexPinUnverified` as before. The installed-version check is unchanged, so an accepted pin that `codex --version` does not print is still refused with `PinMismatch`. Claude is not affected: its pin is checked only against the installed Claude, and a `claude` entry is refused when the configuration is read.

Decoding is strict. An entry with an unknown or missing key, another client, a version `codex --version` would not print (`codex-cli <major>.<minor>.<patch>`, no leading zeros, an optional pre-release of letters and digits in dot-separated parts, none empty), a note that breaks a change's note rules, a malformed model, or the same version and model given twice (an absent model counting as the verified one) refuses the whole file with `ConfigUndecodable`. The reason names `acceptedPins` and the entry's index. A malformed `models` refuses it too, the reason naming `models` or `models.codex`. Neither key is part of the target binding.

When Codex ends a run because the login does not offer the model, it says so in an `error` event and a `turn.failed` ("model is not supported when using Codex with"). Classification still records `Unclassified`, and the launch prints one line on stderr after its result. The line gives the configured model and the fix. The words are read from those two events only, never from an item or the model's prose, and a usage limit ranks first. Only the failure that ended the run counts: the last `turn.failed` that holds a message, or the last `error` when no `turn.failed` holds one. A missing, empty or blank message names no cause. So a matching `error` followed by an unrelated `turn.failed` prints no line, and a matching `error` followed by a `turn.failed` with no message (or a blank one) prints it.

Nothing in code ties an entry to a probe; accepting a version or a model is the owner's discipline (dogfood-29 ruling 7). Install the version. Then have the containment probes E1 (both final argvs) and E2 (the containment script under the final argv and rendered profile) run against it with the model, as the Codex editing design's probe list defines them. The scripts are not in the repository, so today the coordinator runs them by hand. Keep the record. Add the entry, whose note points to the record; for another model the entry also holds `model`. Set `pins.codex`, and `models.codex` for another model. In `reviewProfile` and `editingProfile`, `status` shows `model` after `configured`, `verifiedModel` after `verified`, and `trust` after `matches`. `matches` still compares with the verified version only. `CodexPinUnverified` gives the pins alone, though the model counts. A Codex cost record holds the model passed to `-m`, but a step with no cost record does not show it. No event records whether the pair was verified or accepted: the configuration and the probe record are the evidence.

## What `next` judges and presumes

`tl next` reports what each command would report, phases included, except in the cases listed at the end of this section. A command stops at the first step that refuses, and `next` shows that step's reasons alone, in the command's order. A `review` whose client is Codex checks, after what the log alone refuses, the review pin, verified or accepted (`CodexPinUnverified`), then its rules on what `status` read, then the reviewer's Codex home and login (`CodexHomeRefused`, `CodexLoginMissing`); a directory of the home that the review would create counts as there. `task review <task file>` checks the pin, then a held restore (`RestoreHeld` alone), then its rules, then the home and login. `session close --finished` first judges its rules with no HEAD. Only when they pass does `next` read the session worktree's HEAD as close reads it. It reads it a single time and judges again, so a moved HEAD shows as `HeadMoved` and a failed read as `GitCommandFailed` or `GitOutputUndecodable`. Where `status` runs no worktree check (no target in force, a refused layout, or git's home unusable), `next` skips the HEAD read and judges the close without one.

The steps `next` cannot take without running the command are presumed to pass:

- the lock and `--attest`;
- setup, what a command opens before its lock: the target, the layout, git's home and the ledger;
- settling, the ledger's settle step;
- file reads: the task file, findings, patches, handoff text, the since-last findings copy, the brief's size, and `task review`'s read of the worktree's uncommitted changes;
- preparation: a client's (the Claude editor's test launch and profile, a Codex directory to create) and the restorer's pre-check;
- admission: pacing and armed waivers.

The snapshot checks (the raw checks, the reviewed tree, drift) stay undecided: `next` does not take a snapshot, so none of them refuses a line and none is presumed to pass. Every other step is judged as the command judges it, except in the cases below. The text says this once, in a line before the verdicts that lists the presumed steps above and the undecided snapshot checks.

Some steps are judged, but `next` does not yet put them in the command's order. The v0.4 design takes them up, with one phase list per command that serves both the command and `next`:

- the Codex editor's own checks, which `next` lists after the rules' reasons (inventory #2 to #4);
- a retry under another command's hold (#9);
- how `WorktreeCheckUnrun` is reported (#12);
- the reviewer `next` names when no review is scheduled (#13).

In these cases the reasons can differ from the command's, or come in another order. These are the inventory's reason-only cases, so the verdict does not change: `next` does not say a command is allowed when the command would refuse it.

Of the lines that say what may run, only the `overrule` line depends on the finding ledger (dogfood-55). Since dogfood-54 `next` and `status` show what became of every finding of the open session, the ledger `tl account` shows in its section "Findings", built by the same function from the same reads. Only the rules of `overrule` and of `change --settles` (dogfood-56) use it, so whether tarlatan can read a review's findings does not affect which other commands may run. With no correction awaited, `next` shows in the `overrule` line the ledger's first open or superseded finding whose id may be offered as an argument, or the placeholder. `next` judges that line by the rule of `overrule`, with the same ledger. Each finding of the awaited review reads its disposition there: `answered, not reviewed` after a correction answered it, say, where `next` used to say `open`. A finding with a settlement in force reads `settled`, which comes after `overruled` and before `answered, reviewed`. When a finding is not overruled and a settlement of it awaits a review, "; settlement by change <opId> awaits a review" follows its disposition, with the reason a review did not count when there is one (dogfood-57, above), and its JSON entry has `awaitingSettlement`. Neither the text nor the JSON shows a lapsed settlement. The text then lists the other reviews' findings that still need something, those whose disposition is `answered, not reviewed`, `not attributable`, `superseded` or `open`, and those with a settlement awaiting a review; a settled finding is only counted. It gives the path and the reason of each findings copy or state directory the ledger could not read, and ends with the count of every disposition. `status` and `next --json` hold every finding, in the field `findingLedger`. The ledger is read without the lock, and nothing is written. The state directory is listed only when a correction followed a review with findings. Each handoff the ledger needs is read once, without blocking or following a link, and the integrity lists and the stopped-review reading judge those same bytes.

## One launch attempt

Before every step, the process that holds the project's lock runs the launch-attempt procedure. The diagram shows the design's version. The note numbers in the diagram come from the design's "Launch attempt" list. The code has no pending requests. The design's scheduler is written, but no command calls it; the owner or coordinator picks the step by the command they run. The code creates no Protected or Drift hold. After a moved HEAD or an unlogged edit tarlatan refuses the command, and it checks protected paths when a step ends. When tarlatan refuses a launch or creates a hold, it stops the attempt and records an armed waiver, if any, as used or expired. A snapshot that fails the raw checks (`SnapshotRefused`) and a tree outside the accepted set (`TreeChanged`, the reviewed tree and the trees logged changes reached from it) are such refusals. Three refusals leave the armed waiver in place. `Drift` keeps it, so the owner can log or undo the edit and launch with the waiver. The launches' departure refusals (`DepartureNeedsReason` and `NoDeparture` of `review`, `implement` and `correct`, and `review`'s `NoReviewedTree`) keep it, since the command line was wrong and the launch never started. And the check gate's `CheckRequired` keeps it, even beside another reason, so the review that follows `tl check` uses it (see "The check gates").

```mermaid
sequenceDiagram
    autonumber
    participant H as Lock holder
    participant L as Project log
    participant U as Usage ledger
    participant G as Worktrees and git
    participant A as Agent process

    H->>L: fold the log at its current position
    alt a request is pending
        H->>H: perform the request (not a launch attempt)
    else no request pending
        Note over H,U: 2. settle this project's grants
        H->>U: cancel orphan grants, charge finished steps at their estimate
        alt any hold other than a quota hold exists
            H->>L: 3. append a refusal
        else
            H->>G: 4. compare the protected digest
            alt change the tranche does not permit
                H->>L: create Protected hold, stop
            else digest matches
                H->>G: 5. check worktree HEAD and tree against the recorded revision
                alt HEAD differs or the tree is not clean
                    H->>L: create Drift hold, stop
                else clean
                    Note over H,U: 6 or 7. waiver, or scheduler and admission
                    H->>U: one transaction: read readings and grants, decide, append Grant
                    alt admitted, or a waiver is armed
                        H->>L: append Intended (carries the grantId)
                        H->>A: spawn in a new process group
                        H->>L: append Launched
                    else refused by pacing
                        H->>L: create Quota hold for that provider, stop
                    else refused only by allocations
                        Note over H: no hold, and the project waits
                    end
                end
            end
        end
    end
```

A launch attempt creates at most one hold, and only when it found none that blocks every launch (rule H1). A launch with `--waive` still runs the admission rule, unless an earlier launch left a quota hold or an armed waiver for its provider. The rule's refusal creates the quota hold, and `--waive` appends the `Waived` event, which releases that hold and arms a waiver for this launch. A waived launch still takes a grant at its estimate. If another writer appended to the project log between the fold and `Intended`, tarlatan cancels the launch's grant at once and the command fails with `LostRace`.

What a launch prints (v0.3.0, dogfood-19): stdout holds its result alone, one JSON object, whatever the agent printed. Once `Intended` is in the log, the launch writes `{"_tag":"Launching","opId":"<opId>"}` on stderr, so a coordinator that runs it in the background learns which operation to wait on; a launch refused before that writes no such line. The agent's output goes to the raw file, and to stderr as it arrives only with `--follow`. A task review prints the same way.

How a coordinator waits (dogfood-21): the append that records a launch's intent also records its launcher, `LauncherRecorded`, the pid of the `tl` process that runs it and that process's start in UTC epoch seconds, read from one `ps` listing rendered with `TZ=UTC0`. A task review records its launcher the same way, right after `TaskReviewIntended`. The coordinator then runs `tl await <opId>`, which reads the log read-only every 2 seconds until the operation's end record is there and prints the result as the launch prints it. Between reads it checks the launcher in a UTC listing: alive is the recorded pid with its start within 2 seconds and not a zombie. When the launcher is gone with no end in the log read after it, the operation can no longer end on its own, and `await` exits 1 naming `status` and `step-ended` (or `task status` for a task review). `--timeout` bounds the wait between rounds only: it is checked after each round's reads, so a round already under way, such as a `ps` that hangs or a log read waiting on a busy database, is not interrupted and can outlast it.

The design's scheduler ([`schedule.ts`](../src/features/schedule.ts)) is written, but no command calls it. It picks among at most three candidates: the correction of the head tranche (the only candidate when the last review asked for changes and rounds remain), its review, and the implement step of the next approved tranche when the review queue has room. Candidates are ordered by their provider's reset time, earliest first, and the first one that passes admission and is not under a quota hold for its provider launches.

## Holds

A launch is allowed only when no hold blocks it and no request is pending. A quota hold blocks only its own provider's steps; every other hold blocks every launch. Holds are keyed by reason and several can exist at once. Each is removed only by its own release event, and one release removes only its own hold. Clock ticks and notifier timeouts never release any hold.

The code creates only the quota hold, when admission refuses a launch, and the launch's `--waive` releases it. Once an interrupted step is recorded with `step-ended`, `retry` restores the tree the step started from, and `back-up` returns the session to an earlier step. `step-ended`, `retry`, and `back-up` are the recovery commands that exist. The design's family of standalone commands (`approve`, `waive`, `reconcile`, `release`, `release-protected`, `adopt`, and `restore`) was never built. The launches' `--waive` flag and `tl check waive` both work, and neither belongs to that family.

The rest of this section describes the design's six holds.

The diagram shows each kind as its own pair of states, because several kinds can be present at once. The only arrows out of a hold are its own release events.

```mermaid
stateDiagram-v2
    direction LR
    state "No Approval hold" as A0
    state "Approval hold" as A1
    state "No Quota hold" as Q0
    state "Quota hold" as Q1
    state "No Uncertain hold" as U0
    state "Uncertain hold" as U1
    state "No Failure hold" as F0
    state "Failure hold" as F1
    state "No Drift hold" as D0
    state "Drift hold" as D1
    state "No Protected hold" as P0
    state "Protected hold" as P1

    A0 --> A1: tranche ended, or first start
    A1 --> A0: Approved, tranche and revision match

    Q0 --> Q1: pacing Hold or Unknown, or rateLimited
    Q1 --> Q0: post-hold reading allows, or Waived

    U0 --> U1: startup finds unsettled operation
    U1 --> U0: reconcile discard or abandon, or Reconciled accept

    F0 --> F1: classified failure, refused or failed commit
    F1 --> F0: Released for that opId

    D0 --> D1: worktree HEAD moved or tree dirty
    D1 --> D0: Adopted, or restore found tree clean

    P0 --> P1: unpermitted protected-digest change
    P1 --> P0: release-protected, with or without accept

    note right of Q1
        Clock ticks and notifier timeouts
        never release any hold.
    end note
```

| Hold | Released only by |
|---|---|
| Approval (tranche, revision) | `Approved` from the CLI, with both fields matching the hold. It includes the protected-path permission for the next tranche. |
| Quota (provider, windows) | For every named window: a reading observed after the hold (by the monotonic clock, in the same boot) and ingested after it (by ledger `seq`) allows. Or `Waived(provider, waiverId)` from the CLI. A passed reset time releases nothing. |
| Uncertain (opId) | `reconcile <opId> discard`, `reconcile <opId> abandon`, or `Reconciled(opId, accept)` with that opId. |
| Failure (opId, class) | `Released(opId)` from the CLI. |
| Drift (worktree, expected, head, dirty) | For the supervisor worktree, `Adopted(revision)` or the completion of a `restore` that found the tree clean. For the review worktree, the completion of `restore --review`. |
| Protected (paths) | `release-protected`, which re-digests and releases if the files match the recorded digest again. With `--accept` it records the current digest as the new baseline and releases. |

A reading observed before the hold never releases it, even if it arrives later. An approval for one tranche and revision does not release a hold for another. A tranche that ends as `notConverged` creates only the approval hold.

[`src/domain/holds.ts`](../src/domain/holds.ts) defines the six hold types.

## The usage ledger

All tarlatan instances on the Mac share one SQLite database, the usage ledger, because they draw on the same subscription accounts. One tarlatan runs per target repository, and the ledger is the only state the projects share. Every ledger write is one `BEGIN IMMEDIATE` transaction, so admissions from different projects run one after the other, and each row gets a ledger-wide `seq` that orders it against every other row.

Admission reserves before it spends: the transaction that admits a step appends a grant for the step's estimate in every window. The grant then follows this life:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Open: Grant appended at admission
    Open --> Canceled: step never launched (lost race, or orphan found by the settle step)
    Open --> Charged: step ended, charged at its estimate
    Charged --> Retired: owner's ledger retire (attestation)
    Canceled --> [*]
    Retired --> [*]

    note right of Charged
        Open and charged grants count
        in every period until retired.
    end note
```

The settle step runs at every launch attempt and at a `finished` session close, so a crash at any point leaves a grant open only until the project's next launch attempt or finished session close. Charges are always the estimate, because no client reports a step's use in the quota's own units. The `ledger retire` command is not built, so every charged grant still counts. Whether tarlatan can stop counting a charged grant without the owner, and what form the retire command takes, are the design's open questions O7 and O8, which the owner parked with pacing.

## How pacing works

Pacing is parked (owner decision of 2026-12-25; "Someday" in [the backlog](backlog.md)). Its admission rule is in the code and runs at each implement, review, or correct launch that finds no quota hold or armed waiver for its provider ([`attempt-admission.ts`](../src/program/attempt-admission.ts)). No usage reading reaches the ledger, and nothing supplies the monotonic clock, so the rule always answers Unknown and creates the quota hold. Every implement, review, and correct therefore needs `--waive`, which appends the `Waived` event that releases the hold and admits that one launch. The rest of this section describes the rule.

Admission is pacing over tarlatan's own records. It bounds tarlatan's launches and reservations. It does not keep the provider's usage count under the cap, and it does not keep the reserve free for the owner's own use: a reading can be old when tarlatan sees it, and a running agent can use more than its estimate.

In plain words:

- Pacing checks once, at launch. Nothing stops a step once it is running.
- Pacing checks the windows listed in policy for the step's provider, whatever readings exist. For Claude these are the five-hour and weekly windows. Live test L2 (2026-11-16) measured Codex's windows, five hours and one week. An idle Codex window's reset time appears to roll forward, and the owner has not decided how to treat that, so the default Codex policy lists no windows.
- Readings belong to periods. Only a reading whose reset time is later than the current period's opens a new period. A drop in usage opens none, and a reading of an earlier period is never used.
- For each window, pacing uses the highest reading of the current period, stale readings included, so a late, lower reading never lowers the figure.
- A window is usable when its current period has a fresh reading and its reset time has not passed. Freshness is measured on the monotonic clock in the same boot: a reading observed in the last 10 minutes (the default) is fresh. The owner never decided how tarlatan would read that clock (open item O11), so no reading is fresh.
- The level of a window is the highest reading plus every grant that still counts, from every project. A window allows a launch when the level plus the step's estimate is at most the cap, `100 − reserve` (30 percent reserve on the five-hour window and 40 percent on the weekly window by default), or the level a spend-down set for this period.
- The estimate is 15 points per role and window. The design's measured estimate, the largest increase among the role's last five finished steps, is written, but no command calls it.
- The answer is one of three. Allow only if every policy window is usable and allows. Hold if a usable window fails. Otherwise Unknown. Unknown never turns into Allow by waiting, and no timer releases a hold. A Hold or an Unknown creates a Quota hold, and `--waive` releases that hold and admits one launch.

Live test L1 (2026-11-16) showed that tarlatan's own Claude output includes usable readings: an ordinary run reports each window's used fraction and reset time ([the results](../research/live/results-2026-11-16.md)). Nothing stores them. The design's "Unattended launches" works out how many launches the defaults would allow.

## Where to read next

- [`src/domain`](../src/domain/README.md): the types, with class diagrams.
- [`src/format`](../src/format/README.md): the decoders.
- [`src/features`](../src/features/README.md): `pace` and the other decisions, with a flowchart.
- [`src/runtime`](../src/runtime/README.md), [`src/program`](../src/program/README.md), [`src/facade`](../src/facade/README.md): the layers for the Effect shell, the wiring and the CLI.
- [The backlog](backlog.md): the plan of record, with what is parked under "Someday".
- [The design](plans/2026-11-14-agent-supervisor-design.md), a historical record since 2026-12-25: Scope, Holds, Pacing, Usage ledger, Stages, Operations and recovery, Open items.
- [The implementation plan](plans/2026-11-15-implementation-plan.md): the original tasks, B1 to B18, and the live test packages.
- [Dependency intake](dependency-intake.md): why each package is there.
