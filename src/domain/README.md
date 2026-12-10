# Domain

Plain data and validators for what the other layers pass around. These include identifiers, clients, roles, steps and outcomes. Usage observations, windows and the pacing policy are here too, as are monotonic stamps, grants and holds. So are the project log's events, the assisted session and its states, snapshot checks, client processes, the three permission profiles and a reviewer's findings. Back to [how it works](../../docs/how-it-works.md).

May import: nothing.

Domain sits at the center of the layer table in `eslint.rules.js`, so every other layer can depend on it and it depends on none of them. Outside `effect`, it imports nothing, which keeps it free of process, file and clock code and easy to test.

Conventions: each closed vocabulary (clients, roles, windows, observation sources, commit refusals) is a named `as const` object, and its schema derives from that object. Schemas and their types share a name. Wall-clock times are epoch milliseconds, used for display and for `now >= resetsAt` only. Freshness and ordering use [`clock.ts`](clock.ts) (`MonoStamp`: monotonic microseconds with a boot id) and the ledger's `LedgerSeq`. [`holds.ts`](holds.ts) declares the six holds of the design's table, and [`grant.ts`](grant.ts) the points a counting grant adds to a window.

The diagrams show type names and the main relations. They do not show every field or its constraints; read the source for those.

## Identifiers, vocabularies and steps

```mermaid
classDiagram
    class TrancheId {
        <<branded string>>
        slug, 1 to 64 characters
    }
    class OpId {
        <<branded string>>
        slug, 1 to 64 characters
    }
    class WaiverId {
        <<branded string>>
        slug, 1 to 64 characters
    }
    class Revision {
        <<branded string>>
        40 or 64 hex digits
    }
    class Clients {
        <<constants>>
        Claude = claude
        Codex = codex
    }
    class Client {
        <<schema, literals>>
    }
    class Roles {
        <<constants>>
        Implementer = implementer
        Reviewer = reviewer
        Corrector = corrector
    }
    class Role {
        <<schema, literals>>
    }
    class RoleClients {
        <<schema, record>>
        one Client per Role
    }
    class defaultRoleClients {
        <<value>>
    }
    class Step {
        <<schema, struct>>
        role
        round
    }
    class Windows {
        <<constants>>
        FiveHour = fiveHour
        Weekly = weekly
    }
    class Window {
        <<schema, literals>>
    }

    Client ..> Clients : values
    Role ..> Roles : values
    Window ..> Windows : values
    RoleClients --> Role : keys
    RoleClients --> Client : values
    defaultRoleClients ..> RoleClients : instance of
    Step --> Role
```

## Outcomes

[`codex-failure.ts`](codex-failure.ts) holds `CodexFailure` (dogfood-31 ruling 6, review mxfj0i23 F2): one Codex `turn.failed` or `error` as Format reads it, with whether it holds a message and whether that message reports a model Codex refuses. Features decides from these, in stream order, which failure ended the run.

A step ends in a `StepOutcome`. A commit ends in a `CommitOutcome`. A tranche ends in a `TrancheEnd`. Each member is a tagged class, and each union is a schema. `ProtectedPathChanged` (Codex editing, D2) is the outcome of an implement or correct whose client ran cleanly but whose changed paths hold a protected name at any depth; it lists those paths and is unusable, as `RateLimited` is. [`protected-names.ts`](protected-names.ts) holds `protectedNames`, the nine names no editing agent may write (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.claude`, `.codex`, `.agents`, `.mcp.json`, `.gitattributes`, `.gitmodules`), moved from Format's `claude-settings-rules.ts` so that Claude's settings, Codex's profile, the end-of-step check, the ignored entries' read and Codex's brief denials share one list, with `hasProtectedComponent` (any component equals a protected name, ignoring letter case) and `endsInProtectedName`. `.agents` follows `.codex` since dogfood-30, because Codex loads a repository's skills from `.agents/skills` (GitHub #4). `protectedDirectoryNames` (`.claude`, `.codex`, `.agents`) says which names are directories, typed as members of the list, and `isProtectedDirectoryName` is what Claude's rule builder reads to deny a directory's contents. `IgnoredEntry` is an ignored untracked path with a protected component and a digest of what is there, which the end-of-step check compares before and after an editing attempt (review finding R1 of 2026-12-08).

```mermaid
classDiagram
    class StepOutcome {
        <<union>>
    }
    class Success
    class ChangesRequested
    class RateLimited {
        windows
    }
    class AuthFailed
    class PermissionDenied
    class MaxTurns
    class Crashed {
        signal
    }
    class Unclassified
    class ProtectedPathChanged {
        paths
    }

    StepOutcome <|-- Success
    StepOutcome <|-- ChangesRequested
    StepOutcome <|-- RateLimited
    StepOutcome <|-- AuthFailed
    StepOutcome <|-- PermissionDenied
    StepOutcome <|-- MaxTurns
    StepOutcome <|-- Crashed
    StepOutcome <|-- Unclassified
    StepOutcome <|-- ProtectedPathChanged

    class CommitOutcome {
        <<union>>
    }
    class Committed {
        revision
        changedPaths
    }
    class NothingToCommit
    class CommitRefused {
        reason
    }
    class CommitFailed {
        error
    }
    class CommitRefusals {
        <<constants>>
        ProtectedPath = protectedPath
        HeadMoved = headMoved
    }
    class CommitRefusal {
        <<schema, literals>>
    }

    CommitOutcome <|-- Committed
    CommitOutcome <|-- NothingToCommit
    CommitOutcome <|-- CommitRefused
    CommitOutcome <|-- CommitFailed
    CommitRefusal ..> CommitRefusals : values
    CommitRefused --> CommitRefusal
    Committed --> Revision
    RateLimited --> Window

    class TrancheEnd {
        <<union>>
    }
    class Passed
    class Abandoned
    class NotConverged

    TrancheEnd <|-- Passed
    TrancheEnd <|-- Abandoned
    TrancheEnd <|-- NotConverged
```

## Observations and policy

An `Observation` is one usage reading. A `Policy` says which windows are checked for each provider and how much to hold back. `defaultPolicy` lists the Claude windows and none for Codex, pending live test L2.

```mermaid
classDiagram
    class ObservationSources {
        <<constants>>
        ClaudeRateLimitEvent
        ClaudeStatusline
        ClaudeUsagePrompt
        CodexAppServer
    }
    class ObservationSource {
        <<schema, literals>>
    }
    class Observation {
        <<schema, struct>>
        provider
        window
        usedPercent
        resetsAt, optional
        observedAt
        source
    }
    class WindowPolicy {
        <<schema, struct>>
        window
        reservePercent
    }
    class ProviderPolicy {
        <<schema, struct>>
        windows, each listed once
    }
    class Policy {
        <<schema, struct>>
        providers
        freshnessMillis
        initialEstimate
    }
    class defaultPolicy {
        <<value>>
    }

    ObservationSource ..> ObservationSources : values
    Observation --> Client : provider
    Observation --> Window
    Observation --> ObservationSource
    WindowPolicy --> Window
    ProviderPolicy "1" o-- "*" WindowPolicy
    Policy "1" o-- "*" ProviderPolicy : one per Client
    defaultPolicy ..> Policy : instance of
```

## Project log events

[`events.ts`](events.ts) holds `ProjectEvent`, the union of every event a project's append-only log can hold, along with `LogPosition`, the log's errors and the `ProjectLog` capability. The members live in eight modules, and `events.ts` re-exports all of them so importers see one module: `ProjectEvent` itself is built in [`project-event.ts`](project-event.ts), which `events.ts` re-exports.

- [`step-events.ts`](step-events.ts): a step's `Intended`, `Launched`, `Finished` and `CommitRecorded`. `Launched` records the leader's process group and, in `leaderStartedAt`, the leader's start time as `ps` printed it right after spawn, or nothing when that read failed.
- [`owner-events.ts`](owner-events.ts): the owner's rulings. `Approved` and `PreApproved` let tranches start. `Waived` arms a waiver, and `WaiverExpired` ends an unused one. `Released`, `Adopted`, `Reconciled` and `ProtectedReleased` record the rest.
- [`worktree-events.ts`](worktree-events.ts): the review queue (`ReviewQueued`, `Unwound`) and `TrancheEnded`. `LedgerBound` binds the ledger. `WorktreeIntended`, `WorktreeCreated` and `Rebased` follow the supervisor worktree; the owner's requests end in `RequestCompleted`. `HoldCreated` includes the hold it creates.
- [`session-events.ts`](session-events.ts): the assisted session's own events (`SessionOpened`, `ReportRecorded`, `HandoffApproved`, `HandoffRejected`, `ReviewChecked`, `StepEndedByOwner` and `SessionClosed`), described next.
- [`session-review-events.ts`](session-review-events.ts): the session's review records: `BriefRecorded`, `FindingsRecorded`, `RulingAdded` with its `FromTaskRuling`, `FindingOverruled`, `RoundsGranted` and the two rollout events, `ReviewRolloutRecorded` and `ReviewRolloutMissing`.
- [`retry-events.ts`](retry-events.ts): `SnapshotTaken` and `SnapshotKept`; for retry and for back-up, a request with three results.
- [`task-review-events.ts`](task-review-events.ts): a task review's events (dogfood-17), each of log format 3. `TaskReviewIntended` records the task path, absolute with every link resolved, the published copy and its SHA-256, each include as `{ source, copy, sha256 }`, the worktree's HEAD as the observation checked it (`headRevision`), the client and the published brief as a `RecordedFile`. `headRevision` is the revision the worktree check returned, which was still HEAD when the observation read HEAD again after its last read; it does not record the HEAD Codex reads, since Codex launches afterwards on the live worktree (dogfood-18a, the owner's ruling R4). It also records what the worktree held beyond HEAD when the review began, since the reviewer reads the live worktree (owner ruling R4, F3): `WorktreeClean` when `git status` printed nothing, or `WorktreeUncommitted` with the SHA-256 of a manifest of the raw tracked diff's SHA-256 against the checked HEAD and each untracked path git listed with its recorded description (dogfood-18a). Equal digests mean the same raw net diff and the same listed paths with the same descriptions. Neither record proves two reviewers saw the same files: changes git does not report, a change `status` reports that the net diff omits, entries git does not list, the kind and contents of special entries (each `other`) and files written while they are read are not covered. `TaskReviewLaunched` records the reviewer's process group and start time, as `Launched` does. `TaskReviewRecorded` records the `StepOutcome` and the findings as an `Option`. The findings are present exactly when the outcome is usable for a reviewer and the block decoded. A `Success` thus holds an empty list, and an unusable review holds none. The event also records the rollout, `RolloutRecorded` or `RolloutMissing`. Its `TaskReviewFiles` name the raw output, the handoff, the final message's file, which is always there and empty when Codex wrote no message (correction 3, F5), and the findings draft when the record holds findings, so `task status` checks the draft's integrity too (correction 2, F5).

- [`task-ruling-events.ts`](task-ruling-events.ts): task rulings and `session open`'s check (dogfood-18), each of log format 3. `TaskRulingAdded` records an owner ruling on a task file by its path, before any session: its `rulingId`, a `TaskRulingId` (`T1`, `T2`, ... per path, in [`ids.ts`](ids.ts)), the resolved `taskPath` in the spelling it was recorded with, the `taskSha256` the file had then, the `text` as given, the ruling of the same path it `supersedes`, if any, and `settles`, the qualified ids `<reviewOpId>:<findingId>` of task review findings it settles. `TaskReviewChecked` records what `session open` found: the session, the task path and digest, the `review` it used (a `CheckedReview` with its op id, recorded HEAD and outcome), or none, `headNow`, whether `required` was set, and the `unsettled` findings' qualified ids.

[`task-review.ts`](task-review.ts) holds what a task review refuses with and what `task status` reports. `NotARegularFile` refuses a task or include path where no regular file is. `TaskReviewBriefTooLarge` refuses a brief above `maxBriefBytes`, 131071 bytes, one argument's limit on Linux less its terminating NUL. A task file whose own bytes exceed that limit is refused with it on the size `fstat` reports on the open descriptor, before any byte is read or decoded (dogfood-18a, the owner's ruling R6). `TaskReviewBriefHasNul` refuses a brief holding a NUL, with the task path and the byte offset, since no argument of a process may hold one. `UncommittedEntryUnreadable` refuses an untracked entry of the worktree that was gone or could not be read, with its path relative to the worktree and `absent` or the reader's reason, and `WorktreeHeadMoved` refuses a review whose worktree HEAD was no longer the checked revision after the observation's last read, with both revisions (dogfood-18a). `TaskStatusReport` holds the task path and what is there now: `TaskFilePresent` with its digest, or `TaskFileAbsent`. It then lists each digest, the current one first. Under each digest come its reviews and the other recorded paths with the same bytes. Each review shows its HEAD and its worktree state, clean or with the digest of its uncommitted changes. A `TaskReviewDone` shows its outcome, whether it is usable, its findings count, its rollout and each file's integrity. A `TaskReviewIncomplete` shows its process group. `TaskStatusStateMissing` is the outcome with no log. It holds the report on an empty history, so the task path and what is there now are still shown (correction 2, F4). The report also lists the path's task rulings (dogfood-18), each a `TaskRulingShown` with its id, digest, the ruling that superseded it or none, its settled ids and its text. What `task status` reports (the review as shown, the file state and the report) is in [`task-status.ts`](task-status.ts).

[`task-rulings.ts`](task-rulings.ts) (dogfood-18) holds the configuration's `TaskReviewSetting`, `{ client, required }` with `client` only Codex, and `defaultTaskReviewSetting`, Codex and not required. `SettledFinding` is one `--settles` reference, and `settledFindingOf` reads `<opId>:<findingId>` split at the first `:`, refusing a bare id, a word with no `:` and an empty finding id. It holds the refusals of `task ruling add`, `TaskRulingUnknown`, `TaskRulingSupersededAlready` and `TaskFindingNotRecorded`, and `session open`'s `TaskNotReviewed`.

## Assisted session

[`session.ts`](session.ts) holds the session's identifiers (`SessionId`, `HandoffId`), the `Sha256` digest, the supervisor worktree's `RecordedGitIdentity` (three absolute paths; decoding refuses a relative one), and the owner's commands, one tagged class each, in the union `SessionCommand`. Its two closed vocabularies are `CloseKinds`, the ways a session closes (`finished`, `abandoned`, `interrupted` and, in v0.2.0, `unconverged`, for a review still asking for changes at the correction limit), and `Attestations`. In [`session-commands.ts`](session-commands.ts), `RoundCount`, a safe integer of at least 1, and `GrantNote`, text that is not blank, are the parts of a grant of rounds (`GrantRounds`, behind `rounds grant`). `Retry`, defined there too, is the command behind `retry --note <reason> --attest` (dogfood-8b); it has no fields, since the rules read the attestation from the checks. `TaskReview`, also in `session-commands.ts`, is the command behind `task review` (dogfood-17); it has no fields either, since the rules read none of its files. `AddTaskRuling`, also there, is the command behind `task ruling add` (dogfood-18), with no fields for the same reason. The one attestation, `quiescence-and-inspection`, is what the owner's `--attest` asserts: no process of an earlier attempt still runs, and the protected inputs were inspected since that attempt. The commands with their data (`AddRuling`, `GrantRounds`, `Retry`, `BackUp` and the rest) are in [`session-commands.ts`](session-commands.ts).

[`session-events.ts`](session-events.ts) puts a session in the log; this paragraph also covers the events of the two sibling modules named at its end. `SessionOpened` and `SessionClosed` bracket it. Each attempt's `BriefRecorded`, appended in batch I right after its `Intended`, gives the path of the file holding the exact brief the client was launched with and that file's SHA-256. Its `ReportRecorded` lists the attempt's raw output file and handoff file with the SHA-256 of each, and is appended in one batch with the attempt's `Finished`. A review whose outcome is usable (`Success` or `ChangesRequested`) adds `FindingsRecorded` to that batch, after `ReportRecorded`: the session, the review's opId and its decoded findings in the reviewer's order, an empty list for `Success`. A crashed or unclassified review records none. `SnapshotTaken`, `HandoffApproved`, `HandoffRejected` and `ReviewChecked` record the handoffs between attempts. `StepEndedByOwner` is the owner's attestation that an attempt with no `Finished` has ended; settlement then charges its grant, and no outcome is written for it. `RulingAdded` records an owner ruling: its id, its non-empty text as given and the earlier ruling it supersedes, if any (v0.2.0, dogfood-6b). A ruling `session open` copied from a task ruling also has `fromTaskRuling`: the task path as that ruling recorded it, its `T<n>` id and its digest (dogfood-18). Such a `RulingAdded` needs log format 3; one without the field needs 2 and is encoded with no `fromTaskRuling` key. `FindingOverruled` records that the owner overruled one finding of a review, named by the review's opId and the finding's id together, with the owner's non-empty note and the id of the ruling appended beside it; `overrule` appends the two in one batch. `RoundsGranted` records that the owner granted the session `count` more corrections, with a note that is not blank (v0.2.0, dogfood-7); its schema refuses a count below 1 or past the safe integers. `SnapshotKept` records a tree kept by ref (v0.2.0, dogfood-8): the session, the point it was kept at, the tree, the ref and the SHA-256 of `.git/info/exclude` when the tree was taken (of the empty input when the file is absent). `session open` appends it between `SessionOpened` and `Approved`. Batch I appends it after `BriefRecorded`. Batch F appends it last, and only when the end snapshot and its ref succeeded. `SnapshotTaken` keeps its meaning, a review's tree. The review events (findings, rulings, rounds, the brief and the rollout) are in [`session-review-events.ts`](session-review-events.ts), the snapshot, retry and back-up events in [`retry-events.ts`](retry-events.ts), and the field schemas they share in [`session-event-fields.ts`](session-event-fields.ts).

Since dogfood-25 (owner ruling 2) `ReviewChecked` has an optional `changes`. It lists the operations of every change logged since the review, in log order, whatever their line. A handoff writes it only when its snapshot is in the accepted set but is not the reviewed tree. Without the field the event encodes as before, with no `changes` key, and needs format 1. With it the event needs format 5. This is the plan's one exception to "no earlier event's format changes". A release that knows only formats 1 to 4 refuses the log as newer, so it never drops the field. A development build from before dogfood-25 that already accepts format 5 decodes the event and drops the field. No release reads or writes format 5, so that is not a compatibility case (owner ruling 16).

Retry and back-up each have a request and three results (v0.2.0, dogfood-8b). `RetryRequested` names the ended attempt, the tree it started from with that tree's `info/exclude` digest, and the owner's note, which is never blank. `StepRetried` says the restore reached that tree; `RetryIncomplete` lists the paths that still differ and what each failed git step printed; `RetryUnverified` gives the reason nothing could verify the result. `BackUpRequested` names its target, the tree, the digest, `keepCount` and the note. Its results are `BackedUp`, `BackUpIncomplete` and `BackUpUnverified`, each with the target. A target is `BackUpToOpen` or `BackUpToAttempt` with an opId, tagged classes in the union `BackUpTarget`, so no string names one. Every one of the eight raises a log at format 1 to 2.

A review records what Codex loaded through its rollout (dogfood-9). A thread id is a `ThreadId` ([`ids.ts`](ids.ts)): a whole lower-case UUID, five hexadecimal groups of 8, 4, 4, 4 and 12 digits joined by hyphens. No path separator gets through, and no fragment of a real id, such as its last group, can select that thread's rollout. `ReviewRolloutRecorded` names the review, the thread id its stream started, the rollout's path under the reviewer's `CODEX_HOME/sessions`, the copy tarlatan published in the state directory and that copy's SHA-256. `ReviewRolloutMissing` names the review and gives the reason in free text: no thread, more than one, no matching file, more than one, or a read or publish that failed. Batch F holds one of the two after `FindingsRecorded` and before `SnapshotKept`. Both need format 2; since dogfood-23 the review's intent append, which holds `ReviewScoped`, has already raised the log to 5 by then.

The back-up targets are defined in `session-commands.ts`, beside the `BackUp` command, whose fields are a target and `keepCount` (dogfood-8c). The event modules re-export them. So the command and the events share them without an import cycle.

[`kept-snapshots.ts`](kept-snapshots.ts) holds what snapshots kept by ref need. `KeptPoint` is `KeptAtOpen`, `KeptAtStart`, `KeptAtEnd` or `KeptAtChange`, the last three with the attempt's or the change's opId. `KeptAtChange` (dogfood-22) is the tree `tl change` logged, and a `SnapshotKept` at it needs log format 5. `KeptRefSegments` holds the ref's last segment for each point, which the writer and status's reading of a ref name share. `keptRefName` builds `refs/tarlatan/<sessionId>/open`, `.../<opId>/start`, `.../<opId>/end` or `.../<opId>/change`, and gives none when an id fails `isRefSafeId`, which requires it to match `^[A-Za-z0-9][A-Za-z0-9_-]*$`. That rule is stricter than `git check-ref-format`, and generated ids always pass it. `KeptRef`, a name read back from git or the log, needs only the `refs/tarlatan/` prefix and no newline, so a name git accepts with U+2028 or U+2029 in it is kept (review 3 F4 re-review). `NamedRef` is one ref as `for-each-ref` names it, its name and the object id it holds, whose object may be missing (dogfood-8a3 ruling 1). `ListedRef` is one ref with an object that exists and, when that object is a commit, the commit's tree, so a ref that points at a tree or a blob is still listed. `UnresolvedRef` is a ref that resolves to no object: a loose ref git does not list, such as a dangling symbolic ref (review 2 F2), or a ref git names whose object is missing (review F5B, dogfood-8a3). The latter keeps the id git listed, which the close deletes it with as the old value; the former has none (dogfood-8a4 F1). `KeptRefEntry` is either. `KeptRefListing` holds the entries a listing found and, when it may miss a ref, the reason; `filesRefStorage` is the one ref storage, git's default, where the listing is complete (review 3 F3). `reftableRefStorage` names the other, and `KnownRefStorage` is either, the only answers to `--show-ref-format` the listing accepts (review F3C). `KeptRefReading` and `SessionKeptRefs` are what status shows; an absent tree or point prints as an absent key (review 2 F6). `LooseRefsUnreadable` is a loose ref directory that could not be read. The failures are `KeptRefNameRefused` (a refusal), `KeptRefFailed` and `ExcludeUnreadable` (failures), and `KeptRefsRemain`, the refs a finished close could not delete. The kept points and the shape of a kept ref are in [`kept-points.ts`](kept-points.ts), what git lists in [`kept-ref-reading.ts`](kept-ref-reading.ts) and the failures in [`kept-ref-errors.ts`](kept-ref-errors.ts).

[`restore.ts`](restore.ts) holds the restore's verdicts (dogfood-8): `Restored`, `RestoreRefused` with the paths to move and why (nothing touched), `RestoreIncomplete` with the differing paths and the failed steps' messages, and `RestoreUnverified` with why the fresh snapshot could not be taken, or why the paths of a fresh tree that differs could not be read. None is an error.

[`rulings.ts`](rulings.ts) holds `Ruling`, one ruling as the briefs list it: its id, its text, the ruling it supersedes and the ruling that superseded it, each optional. `OverruledFinding` holds an overruled finding's review, its finding id and its ruling. `GrantedRounds` holds one grant of correction rounds as the fold keeps it: its count and its note. `RulingId`, in [`ids.ts`](ids.ts), is `R` and a positive decimal integer. Rulings are numbered `R1`, `R2`, ... in session order, and every `RulingAdded` counts.

[`session-state.ts`](session-state.ts) declares the states that Features folds from the log. Each open state holds the session's facts (`OpenSession`): how it was opened, its attempts in log order, its recorded reports, the number of corrections launched, the tree the latest review was given, its rulings in order with their supersede marks, each usable review's recorded findings, the overruled findings and its grants of rounds (`roundsGranted`, in log order). Features computes the correction limit from the grants, so the state holds only the grants. These are plain arrays and structs, since `status` prints the state encoded. The fold also returns the waiver armed for each provider (`ArmedWaivers`). The diagram shows the events that move the state on the usual path; `SessionClosed` moves any open state to `SessionEnded`, and the close rules in Features decide which close each state allows. The session's line of attempts and its report are in [`session-line.ts`](session-line.ts).

```mermaid
stateDiagram-v2
    [*] --> NoSession
    NoSession --> OpenNoAttempt : SessionOpened
    SessionEnded --> OpenNoAttempt : SessionOpened
    OpenNoAttempt --> AttemptIncomplete : Intended
    AttemptIncomplete --> AwaitingHandoff : Finished
    AttemptIncomplete --> Interrupted : StepEndedByOwner for every incomplete attempt
    AwaitingHandoff --> AttemptIncomplete : next Intended
    AwaitingHandoff --> Rejected : HandoffRejected
```

`AwaitingHandoff` holds the role and outcome of the attempt at the session's position (the last finished one, unless a retry or a back-up moved it) and whether the outcome is usable; an unusable one leaves only `ruling add`, `rounds grant`, `back-up` to an earlier target and `close --abandoned`. `ruling add`, `rounds grant` and `back-up` are allowed in every `AwaitingHandoff` state and after `HandoffRejected`, since they launch nothing and need only an open session with no incomplete attempt. A completed back-up clears the rejection (dogfood-8c).

Since dogfood-8b `OpenSession.corrections` is the count of corrections the session's line counts, and `reviewedTree` follows the line too (Features' `session-line.ts`). `heldRestore` is the retry or back-up the session is held by: a `HeldRestore` with its `RestoreRequest` and its last `HeldResult`, if any. A hold never changes the state's tag, so a held retry stays `Interrupted`. `StepRetried` returns the state to the one before the withdrawn attempt's `Intended`, and `BackedUp` to `AwaitingHandoff` for the target, or `OpenNoAttempt` for the open, with any rejection cleared. Since dogfood-8c `OpenSession.backUpTargets` holds the line's back-up targets, so the rules and status read them from the state. Since dogfood-22 `OpenSession.currentTree` holds the session's current tree, the tree a hand edit is judged against: some only in `OpenNoAttempt` and a usable `AwaitingHandoff`, and only when that tree was kept; Features computes it. Since dogfood-23 `OpenSession.lastReview` is the last usable review on the current line with the tree it was handed (a `ReviewedPoint`), the base of a since-last review, and `OpenSession.standingGate` is the gate review that stands on the current line, the latest when several do. Each `SessionAttempt` holds its `scope`, the review's `ReviewScoped` (none for a review recorded before dogfood-23 and for the other roles), and `chosen`, the `ClientChosen` of a departure, which `status` prints with its reason. `LineReport` is the line as status shows it: the position, each attempt as a `LineEntry` with its parent and its `LineStanding` (`OnCurrentLine`, `Superseded`, `Withdrawn` or `Unfinished`), and the corrections counted beside the limit. `RateLimitedAttempt` (dogfood-13, in [`rate-limited-attempt.ts`](rate-limited-attempt.ts)) is the attempt Features selects after Claude's usage limit cut it off: its operation, role and rejected windows, and the typed `BackUpTarget` that goes on. `RateLimitedReport` is the same attempt as status shows it, with that target spelled as the `back-up` command.

Since dogfood-25 a Codex attempt cut off by its usage limit is selected the same way, with no window. `OpenSession.postReviewChanges` lists the changes logged after the review the reviewed tree comes from. With no such review it lists every change since the open. Each entry is a `PostReviewChange` ([`change-events.ts`](change-events.ts)): the change's `opId`, `by`, `note`, `paths` and `patchDigest`, the fields `status` and `close --finished` show. `OpenSession.postReviewTrees` lists the same changes' trees, in the same order, each a `ChangeTrees`: its `opId`, `from` and `to`. Features computes the accepted set from those trees and the reviewed tree, so the rules need nothing but the state (coordinator ruling R1); the set itself is not a field of the state.

## Snapshots and client runs

[`snapshot.ts`](snapshot.ts) holds the snapshot's raw-check types. `ObservedEntry` is what Runtime found at one tree entry's path, read with `lstat` and never through a link at the path itself: a regular file with its executable bit and blob id, a symbolic link with the blob id of its link text, another kind, nothing, or an unreadable path. `SnapshotMismatch` is one entry the bytes on disk do not support, and `SnapshotVerdict` is either `SnapshotConsistent` or `SnapshotInconsistent` with every mismatch in tree order. `ReviewCurrency` says whether a review still applies: `ReviewCurrent` only when the fresh snapshot is the reviewed tree. Blob ids are `BlobHex`, SHA-1 only, and a repository in another object format fails with `SnapshotObjectFormatRefused`. The preflight's types come next (review finding B08). `WalkedChild` is one directory entry with its kind. `PreflightFinding` is a `GitlinkInBase`, a `NestedRepository`, a `SpecialFile` or a `WalkUnreadable`, and `SnapshotPreflightRefused` lists every finding when the preflight refuses before staging. `WalkStep` is the walk's next step for one entry: `WalkInto` a directory or `WalkFound` a finding, each with whether git must first say the path is not ignored. The observations assume the assisted rung's quiescence (review limit L02): the directories above a path are trusted to stay put. The preflight walk and its findings are in [`snapshot-preflight.ts`](snapshot-preflight.ts).

[`entry-action.ts`](entry-action.ts) holds `EntryAction`, what the entry reader does once `lstat` has named an entry's kind (dogfood-18a, the owner's ruling R2): `ReadLinkText`, `OpenRegularFile` or `RecordOther`. It also holds `EntryKind`, the kinds Runtime decodes from `lstat`'s mode: `SymbolicLinkKind`, `RegularFileKind`, `DirectoryKind`, `FifoKind`, `SocketKind`, `CharacterDeviceKind`, `BlockDeviceKind` and `UnknownKind` (the owner's ruling R4). Features decides the action from the kind, and Runtime performs it.

[`process.ts`](process.ts) describes a client's process as tarlatan records and observes it. `ProcessLeader` is the leader's pid, its process group and its start time, which `Launched` records. A start time is kept as the text `ps -o lstart` prints, so an equal pid with equal text identifies a process to the second. `ProcessEvidence` is what a later listing shows about that leader and its group. It is advisory only. A listed row (`ProcessRow`) also holds its `state`, the text of `ps`'s `STAT` column, non-empty with no spaces (dogfood-21), whose first letter is `Z` for a zombie. Tarlatan never signals, and an empty listing is not evidence of cleanup. A line of a client's stdout is a `StdoutLine`: its text when its bytes are UTF-8, or an `UndecodableLine`, which classification counts as malformed (review finding R04). The module also holds the typed failures of starting a client and of reading the listing.

[`profiles.ts`](profiles.ts) builds the three fixed permission profiles as argv: Claude's editing argv, Codex's review argv and, since dogfood-23, Claude's review argv (`claudeReviewArgv`, below). `claudeEditingArgv` is Claude's `-p` with stream-json output, `--permission-mode dontAsk` and the settings file tarlatan writes, for the implementer and the corrector. Under the owner's ruling of 2026-11-20 (L03) it also passes `--setting-sources project,local`, which keeps out the user's settings and hooks. It passes `--strict-mcp-config` with no `--mcp-config` as well. No MCP server starts then: none from a project `.mcp.json`, none at user scope and no claude.ai connector. None of the three profiles has a bypass flag or resumes a session.

`codexReviewArgv` is the reviewer's profile (dogfood-9 owner ruling 2): `codex exec -c approval_policy="never" <permissions> -m <model> -c model_reasoning_effort="medium" -c cli_auth_credentials_store="file" --ignore-user-config --strict-config --ignore-rules -c skills.bundled.enabled=false --disable plugins --disable apps --disable hooks`, then the tool switches, then `--json --output-last-message <file> -- <brief>`. The tool switches and `--strict-config` came with Codex editing (design 2026-12-07, "The review profile's gaps"): `--disable multi_agent`, `--disable goals`, `--disable memories`, `--disable image_generation`, `-c agents.enabled=false`, `-c web_search="disabled"` and `-c tools.experimental_request_user_input.enabled=false`. `--strict-config` makes an unknown key in a `-c` value an error instead of a silent no-op. Probe E1 ran these flags in the editing argv; the review argv as a whole needs one exec run before it ships. Each `-c` value is one argument with its TOML quotes, and no element holds shell quotes. The model is the input's, the configured `models.codex` (dogfood-31 ruling 4). The effort comes from `verifiedReviewProfile`. That constant also holds the Codex version and model the profile was verified on, `codex-cli 0.170.0` with `gpt-6.2-sol`; with that model the argv is v0.3.1's byte for byte. A configured (pin, model) pair that is neither that pair nor one the owner accepted refuses `review` with `CodexPinUnverified`, which gives both pins; the editing profile's pair is checked the same way for a Codex `implement` or `correct`. A configured pair's trust is one of three classes (`PinTrust`, dogfood-29 ruling 3): `PinVerified`, `PinAccepted` with the owner's note, or `PinUnverified`, the one that refuses. [`client-pins.ts`](client-pins.ts) holds `AcceptedPin`, an owner-accepted Codex version with its note and, since dogfood-31, an optional model. It also holds `CodexPinSettings`, what the trust is judged from: the pins, the accepted list, the configured models. Last comes `VerifiedCodexPair`, a profile's verified version with its model. [`codex-model.ts`](codex-model.ts) holds `ClientModels` (Codex's model alone) and `CodexModel`, the rule a model name meets: 1 to 100 ASCII letters, digits, `.`, `-` and `_`, the first a letter or digit. `defaultCodexModel` is the verified model an absent `models.codex` stands for. `entryModel` gives the model an entry accepts its version with, the verified one when it has none. The `--` keeps a brief that starts with `-` the prompt. Login storage in a file lets tarlatan see whether the reviewer's own login exists. With the home tarlatan provisions, no user configuration, no MCP server and no user skill loads. The coordinator's probe of 2026-11-29 (`research/live/codex-discovery-2026-11-29.md`) confirmed that Codex 0.170.0 accepted the argv before those additions. Host-managed configuration stays outside what it controls.

Since dogfood-33 (ruling 1) `codexReviewArgv` takes `permissions`, the rendered permission profile's three `-c` pairs, and puts them just before the model flags, in place of `--sandbox read-only`, which would override the profile. Domain does not render them: Format's `codexReviewPermissions` renders and checks them, and Program passes them in. [`review-temporary.ts`](review-temporary.ts) lists the variables the review points into its temporary directory: `TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX` and `XDG_CACHE_HOME` (ruling 3), `HOME` with its directory's name, `home` (owner ruling R2), and `xcrun_db`, Xcode's tools' cache, with its file's name (owner ruling R4). It also lists what `reviewerCacheVariables` may not hold (ruling 4). Those five are refused. So are `HOME`, `CODEX_HOME` and `PATH`, and any name starting `GIT_`, `CODEX_` or `OPENAI_`.

[`codex-flags.ts`](codex-flags.ts) holds the flag lists both Codex argvs share: approval, the model, isolation and the tool switches, so a switch added for one reaches both. [`codex-editing-profile.ts`](codex-editing-profile.ts) holds Codex's editing argv for the implementer and the corrector (design 2026-12-07, "Argv"; owner approval D1 to D14). `codexEditingArgv` is `codex exec -c approval_policy="never"`, the model flags for the configured model, `--strict-config --ignore-rules -c skills.bundled.enabled=false --disable plugins --disable apps --disable hooks`, the tool switches, then `--json --output-last-message <file> -C <worktree> -- <brief>`. It has no `--sandbox`, which would override the named permission profile, and no `--ignore-user-config`, which would skip the profile's file; the containment comes from the profile Format renders into the Codex home's `config.toml`. `verifiedEditingProfile` holds the version, model and effort probes p1 to p3, E1 and E2 ran (`codex-cli 0.170.0`, `gpt-6.2-sol`, `medium`). No launch uses the editing argv yet; slice 2 wires it.

[`findings.ts`](findings.ts) holds a reviewer's `Findings`: each has an id, a severity in the reviewer's own words, an optional file and a summary. An empty list asks for no changes. `NoFindingsBlock` and `MalformedFindings` are the decoder's failures; a review run that ends cleanly with either is `Unclassified`. Since dogfood-26 (ruling 11) a final message holding the line `Review incomplete: <reason>` outside a fence or a quote is `MalformedFindings` whatever its block holds, so the review is `Unclassified`, records no findings and publishes no draft. Finding ids restart in each review, so the owner names one as `<reviewOpId>:<findingId>` (dogfood-14). `qualifiedFindingId` writes that word. `findingReference` reads the owner's word back. The word is qualified when it holds `:` and the text before its first `:` decodes as an `OpId`; the rest is then the finding id. Any other word is bare. A reviewer's own id `R2:F1` of review `op` is therefore `op:R2:F1`. `Overrule` in `session.ts` holds the review a qualified id gives, `reviewOpId`, none for a bare id.

[`next.ts`](next.ts) holds `NextReport`, what `next` reports (dogfood-14). With no log, it is `NextStateMissing`, with the state directory and the log path. Otherwise it is `NextSummary`. That holds the state's name and the open session's id and tranche. It holds the `LastAttempt` on the current line and the `NextRounds`. It holds the `AwaitedReview` with each `AwaitedFinding`, and the paths of the handoff and the findings draft when their files exist. Since dogfood-23 it holds `gateOwed`: the gate's client while the gate review is owed, none otherwise; since dogfood-24 whenever the session's `nextReview` owes it. A `JudgedCommand` on the `review` line also holds `scheduled`, the `ScheduledReview` it is judged as, a client and a scope, absent from the JSON on every other line. The `implement` and `correct` lines of an open session also hold `editor`, the session's implementer or corrector (review finding R4 of 2026-12-08). The text prints it as `gate owed: <client>; the review below is the gate review`, between the findings draft and the presumption line. Last comes one `NextLine` per command. Each `NextLine` is either a `JudgedCommand` or `NoIncompleteAttempt`. A `JudgedCommand` pairs the `SessionCommand`, with the arguments it was judged with, and a `NextVerdict`: `NextAllowed`, `NextAllowedWithWaive`, or `NextRefused` with the reasons' tags. `NoIncompleteAttempt` is shown and never judged. A refusal is kept as its tag, never as the whole reason. `status` shows the same `AwaitedFinding` list as `awaitedFindings`. [`member-name.ts`](member-name.ts) holds `memberName`. It gives the member of a tagged union that a value belongs to, read from each member's schema and identifier, never from the value's tag field. `next` uses it for each state, refusal and outcome it shows by name. [`printable.ts`](printable.ts) holds `printable`, which shows every control or format character and every line or paragraph separator as `?`, and `tl-test`'s output tail prints through it. It also holds `reversiblyPrintable`, which `next`'s text prints through: it keeps the same characters off the terminal but writes each as `\u{` its code point in hexadecimal `}`, with a backslash doubled, so the text reads back to the one value and two finding ids never print alike (dogfood-14 review 3 F2). `isUnsafe` says whether one character is one of those; Format's `oneLineShellWord` uses it. Both also cover a lone UTF-16 surrogate, which UTF-8 output would write as U+FFFD (review 5 F2). `copyableArgument` says whether a finding id is made entirely of `A-Z a-z 0-9 . _ -`; only such an id is offered as an `overrule` argument by `next`, since no shell, encoding or terminal changes it (the owner's rulings R7 and R8). `next.ts` also holds `placeholderFindingId`, the literal `<findingId>` that `next` judges `overrule` with when it has no id to offer.

[`attributes.ts`](attributes.ts) holds the attribute check's readings and refusals. [`attribute-allowance.ts`](attribute-allowance.ts) holds `AttributeAllowance`: exact lines a target may keep in its root `.gitattributes` (owner decision M09, option a). `noAttributeAllowance` permits no line. A configuration may name only `ApprovedAttributeAllowance`: no line, or Waxwing's `*.wxw linguist-language=Rust` (`waxwingRootLine`) once (batch review B06). Any other line, or that line twice, fails to decode, so configuration cannot enable a conversion, a filter, a diff or merge driver or a macro. The general `AttributeAllowance` stays for the check's own tests and factories. The tree and attribute readings are in [`tree-reading.ts`](tree-reading.ts) and the allowance in [`attribute-allowance.ts`](attribute-allowance.ts).

Read next: [Format](../format/README.md) and [Features](../features/README.md), which import these types.

## Production boundaries

[`worktree-errors.ts`](worktree-errors.ts) holds the refusals and failures of creating and checking the supervisor worktree, apart from [`worktree.ts`](worktree.ts), which holds its readings. Both take their text git printed from [`git-text.ts`](git-text.ts). [`ledger-rows.ts`](ledger-rows.ts) holds the ledger's rows, what each kind records and the union of them, apart from [`ledger.ts`](ledger.ts), which builds on them.

[`git-home.ts`](git-home.ts) holds what Runtime reads at git's private `HOME` (batch review B02). The path is empty (`HomeAbsent`), holds an entry (`HomeFound`), or could not be read (`HomeUnreadable`). A found entry records whether it is a link or a directory, its permission bits, its owner and how many names it holds. The refusal, `GitHomeRefused`, lists each reason the home cannot be used.

[`codex-home.ts`](codex-home.ts) holds the reviewer's own Codex home (dogfood-9). Under `<stateDir>/codex-home` sit `home/`, the reviewer's `HOME`, and `codex/`, its `CODEX_HOME`. The login is `codex/auth.json`. `codexHomeForbidden` lists the entries that may not exist: `codex/AGENTS.md`, `codex/AGENTS.override.md`, `codex/skills`, `home/.agents` and `home/.codex`. `codex/config.toml` left the list with Codex editing (owner, D1 of 2026-12-07): a Codex editing launch writes its named permission profile there, and a review never loads it, since its argv passes `--ignore-user-config`. `codexConfigForbidden` and `codexUserForbidden` hold the names under each directory. `CodexHomeReading` holds the three directories and the login, each a `CodexEntryReading`, with every forbidden entry found and, apart from them, every one whose presence could not be ruled out, as a `CodexEntryUninspected` with the failure's message (for example a `codex/` that may not be searched). A path is absent, found (`CodexEntryFound`: link, directory or regular file, the mode with its special bits, the hard-link count, the owner), unreadable, or `CodexEntryUnchecked` when a directory above it is not a real one, since `lstat` would follow that link. `CodexHomeRefused` lists each reason the home cannot be used. `CodexLoginMissing` holds the login's path and the exact command the owner runs once to make it.

[`store-directory.ts`](store-directory.ts) holds what Runtime reads at the state directory's or the ledger directory's path (dogfood-1 finding). Nothing is there (`StoreDirectoryAbsent`, which records whether the parent is a directory), an entry is there (`StoreDirectoryFound`, which records whether it is a link and whether it is a directory), or the path could not be read (`StoreDirectoryUnreadable`). Program reads the resolved path, so a symbolic link to a directory is followed (owner ruling, dogfood-2). A creation fails with `StoreDirectoryUnreadable` when `mkdir` fails and with `StoreDirectoryModeUnset` when `mkdir` succeeds and `chmod` fails. Features answers `CreateStoreDirectory` or `UseStoreDirectory`, or refuses. `StoreDirectoryParentMissing` is the refusal of a missing directory whose parent is missing too, and it records both paths. `StoreDirectoryRefused` records a resolved path that is not a directory, could not be read or created, or kept a mode other than 0700 after tarlatan created it.

[`store-version.ts`](store-version.ts) holds the format version of the two SQLite stores, the shared ledger and each project's log (dogfood-5). Runtime keeps it in SQLite's `PRAGMA user_version` header field. Each store has its own known version (v0.2.0): `knownLedgerVersion` is 1 and `knownLogVersion` is 5 (dogfood-22; it was 4 from dogfood-20, 3 from dogfood-17 and 2 in v0.2.x). Format 5, `sessionRecordFormat`, is needed by `ChangeRecorded`, by a `SnapshotKept` whose point is `KeptAtChange`, since dogfood-23 by `ClientChosen`, `ReviewScoped` and `GateWaived`, since dogfood-24 by `PolicyRecorded`, and since dogfood-26 by the five check events (`CheckIntended`, `CheckCommandStarted`, `CheckCommandRecorded`, `CheckEnded` and `CheckWaived`); a `SnapshotKept` at any other point still needs 2. So the first `session open`, the first `tl change`, the first `tl check` or `tl check waive`, or the first review of a session opened before dogfood-24 raises a log to 5. `decideStoreVersion(version, known)` turns a version read into one of five values against the store's known version: `StoreUnstamped` for 0 (a store v0.1.0 wrote, already in format 1), `StoreOlderReadable` from 1 up to `known - 1` (a log at 1, 2, 3 or 4, which this release reads as it is), `StoreCurrent` for `known`, `StoreNewer` above it and `StoreVersionInvalid` below 0. `StoreOlderReadable`, `StoreNewer` and `StoreVersionInvalid` record the version `found`. A writer stamps an unstamped or new store `firstStoreVersion`, 1, never the known version. Each event needs a format, `formatNeeded(event)`: 2 for the events v0.1.1 does not decode (`FindingsRecorded`, a `RulingAdded` without `fromTaskRuling`, `FindingOverruled`, `RoundsGranted`, `SnapshotKept`, the eight events of retry and back-up, the two rollout events of a review, and a `SessionClosed` whose close kind is `unconverged`, a kind v0.1.1 does not decode; other closes need 1), 3 for what v0.2.x does not decode: the three task review events, `TaskRulingAdded`, `TaskReviewChecked` and a `RulingAdded` with `fromTaskRuling` (dogfood-18), 4, `coordinatorFormat`, for `StepCostRecorded` (dogfood-20) and `LauncherRecorded` (dogfood-21), which no release before v0.3.0 decodes, 5, `sessionRecordFormat`, for `ChangeRecorded` and a `SnapshotKept(KeptAtChange)` (dogfood-22), for `ClientChosen`, `ReviewScoped` and `GateWaived` (dogfood-23), for `PolicyRecorded` (dogfood-24), for a `ReviewChecked` with `changes` (dogfood-25), for the five check events (dogfood-26), for a `Finished` whose outcome is `ProtectedPathChanged` (Codex editing, D2; [`log-format-finished.ts`](log-format-finished.ts)) and for `PathsDeleted` (Codex editing, D3), and 1 for every other event, a `ReviewChecked` without `changes` and every other `Finished` among them. It is a match over every event tag, so a new event does not compile until it is classified. `batchFormat` is the highest format in a batch, and `raisedLogVersion(present, needed)` is the version an append raises the log to: `needed` when it is at least 2 and above `present`, none otherwise. So a v0.2 event never raises a log at 2, a batch of format 1 leaves a log at 0 or 1 as it is, and the append that records the intent of the first implement, correct or task review raises a log below 4 to 4, because it holds `LauncherRecorded`; a release that knows 3 refuses it, and v0.2.x refuses it too. Since dogfood-23 the intent of the first review raises a log below 5 directly to 5, because it also holds `ReviewScoped`. Since dogfood-24 `session open` raises it to 5 first, because its batch holds `PolicyRecorded`. Since dogfood-22 the append of the first successful `tl change`, which holds `SnapshotKept(KeptAtChange)` and `ChangeRecorded`, raises a log at any format from 1 through 4 directly to 5, with no stop at 4; a release that knows only 4, such as dogfood-21's, refuses it. From dogfood-21 until dogfood-22, 4 was the known version, so that intent append raised a log to the known version. Before dogfood-21 (from dogfood-17), a task review's intent held no `LauncherRecorded`, so the first task review raised the log only to 3, which v0.2.x refuses as newer; a log a release of that time left at 3 is read as it is, and its next launch or task review raises it to 4. The ledger is never raised. No outcome lowers a version. A newer store is refused with `StoreVersionNewer`, which records the store's `path`, the version `found` and the store's own `known` version. A negative one is refused with the store's own error and the reason `invalidVersionReason` gives, since no tarlatan release writes a negative version. The log's formats and what each event needs are in [`log-format.ts`](log-format.ts), and the format numbers themselves in [`log-formats.ts`](log-formats.ts), which it re-exports.

[`step-cost.ts`](step-cost.ts) holds what a step or a task review cost, as its client reported it (dogfood-20; the coordinator plumbing design, section 3). `StepCostRecorded` records an `opId`, its `client` and `reported`, one of four values. `ClaudeCost` holds `results`, `endedOnResult`, the last result's `dollars` and `byModel`, one `ClaudeModelUsage` per model, sorted by model name in code-unit order, since `JSON.parse` reorders keys that look like integers. `CodexCost` holds `turns`, the `model` the launch passed to `-m` (the configured one since dogfood-31 ruling 7; before, the review profile's) and `tokens` (`CodexTokens`). `NoCostReported` means the stream held no cost event, and `CostRawUnreadable` records why the published raw file could not be read. Each client keeps its own field names. A field the client left out or gave an invalid value is absent, never 0: `TokenCount` is an integer from 0 to `Number.MAX_SAFE_INTEGER`, and `Dollars` a finite number from 0. `ClaudeResultReport` and `ClaudeCostLine` are what Format decodes from one line and Features reads. [`step-cost-totals.ts`](step-cost-totals.ts) holds what `status` shows of the open session's costs: `SessionCosts`, each attempt's `AttemptCost` with a `ShownCost` (the recorded value or `CostUnrecorded`), and `ClaudeTotals` and `CodexTotals`. A `Total` is a `sum` with `from`, the count of attempts that gave a value. A `CheckedTotal` is a `Total` or `TotalOverflowed`, which stands in for a token sum past `Number.MAX_SAFE_INTEGER` or a dollar sum that is not finite. `task status` shows each review's `ShownCost` as `cost`.

[`change-events.ts`](change-events.ts) holds a hand edit logged between steps (dogfood-22; the shared session record design, section 2). `ChangeRecorded` holds the session and the change's `opId`. `by` says who logged it, one of `ChangeAuthors`. `note` is the owner's reason. `from` is the current tree the change started from, and `to` the tree it logged. `paths` lists every differing path in git's order, each a `PathChange` with one of `PathChangeStatuses`. `patchFile` and `patchDigest` locate the published patch.

A `ChangeNote` is 1 to 500 code points with at least one that is not whitespace. It holds none of U+0000 to U+001F, U+007F, U+0085, U+2028 or U+2029. It is kept exactly as given. The two vocabularies stay out of the closed-name lint list, as `SpendDownEndCauses` does (owner ruling 2). The event needs log format 5. `LogChange` in [`session-commands.ts`](session-commands.ts) is the command the rules judge.

[`check-endings.ts`](check-endings.ts) holds what `tl check` runs and how it ends (dogfood-26 rulings 1, 2 and 4). `CheckSetup` is the configured setup as a check records it. `ConfiguredCheck` is one configured command. `ChecksSetting` is the decoded `checks` block: an optional setup and at least one command. Each entry ends with one `CheckEnding`: `Exited { code }`, `TimedOut`, `Signaled { signal }`, `NotStarted { reason }`, `Skipped` or `Lost { reason }`. A check ends with one `CheckOutcome`: `Passed`, `Failed` or `NotRun { reason }`. The reason is one of `CheckNotRunReasons`. `Interrupted` among them is only ever read, never appended. The vocabulary stays out of the closed-name lint list.

[`check-read-outcome.ts`](check-read-outcome.ts) holds how a check's outcome reads (dogfood-35 ruling 1). `CheckReadNotRunReasons` has one reason, `TimedOut`, which is only ever read, never appended, as `Interrupted` is. It is not one of `CheckNotRunReasons`, so `CheckEnded` refuses a `NotRun(TimedOut)` and the log's vocabulary is 0.3.4's. `NotRunTimedOut` encodes as `{_tag: "NotRun", reason: "TimedOut"}`. `ReadCheckOutcome` is `Passed`, `Failed`, `NotRun` or `NotRunTimedOut`; `ShownCheck` in `check-status.ts` and `tl check`'s result hold it. `CheckEndRead` is what `tl await` prints of a check's end: 0.3.4's `{_tag: "CheckEnded", opId, outcome}` with the read outcome.

[`check-events.ts`](check-events.ts) holds the five events, each of log format 5. `CheckIntended` records the session, the tree, the setup and commands as configured, and `again`. `CheckCommandStarted` records an entry's holder pid, with its start when the UTC listing gave one. It is appended before the holder is sent its command, so liveness can be read after `tl` dies and no command runs whose group the log does not name. `CheckCommandRecorded` records an entry's name, argv and ending. It also records the entry's duration and its published output with the output's digest. `CheckEnded` records the outcome. `CheckWaived` records a waiver of one tree with its note. `RunCheck { again }` and `WaiveCheck` in [`session-commands.ts`](session-commands.ts) are the commands the rules judge. [`check-status.ts`](check-status.ts) holds `SessionChecks`, what `status` shows of a session's checks, each absent when there is none: `inProgress`, a running check with the tree it checks, which need not be the current tree; `latest`, the last check that ended, a check that reads as interrupted (`NotRun(Interrupted)`) or a waiver on the current tree; `satisfied`, the last completed check or waiver there; and `listingFailed`, the reason the process listing could not be read when a check with no end needed it. `OpenSession.checks` holds it. The key is optional: the fold leaves it out, and `status` fills it in. [`launcher.ts`](launcher.ts) adds `GroupedProcess`, a listed process with its group.

[`client-events.ts`](client-events.ts) holds the events of client selection's slice 1 (dogfood-23; the client selection design, "Launch" and "The gate at close"). `ClientChosen` records a review that departs from the schedule: the session, the review's `opId`, the `scheduled` and the `chosen` `ClientChoice` (a client and, for a review, a scope) and the owner's `reason`, a `ChangeNote`. It is the first event of the review's batch I, before `SnapshotTaken`, so nothing comes between the review's `HandoffApproved` and its `Intended`. A review that follows the schedule records none. `ReviewScoped` records every review's scope, right after its `Intended`: one of `ReviewScopes`, `whole` or `since-last`, with `sinceTree`, the last reviewed tree, present exactly for `since-last`; decoding refuses any other pair. A review with no `ReviewScoped`, as every review before dogfood-23, was whole. `GateWaived` records a finished close that waived the gate review, with its `note`, also a `ChangeNote` and also the `SessionClosed` note. All three need log format 5. `ReviewScopes` is a closed vocabulary in the lint list. It lives in [`review-scope.ts`](review-scope.ts), which imports nothing from Domain, so `session.ts` can name it without an import cycle; `client-events.ts` re-exports it.

[`client-policy.ts`](client-policy.ts) holds `ReviewSchedule`, who reviews each round: the first review, a review after one that asked for changes and the gate review, with the scope of the reviews between. `ClientPolicy` (dogfood-24) adds the `implementer` and the `corrector`, each an `EditingClient`, either client since Codex editing. `defaultPolicy` is the default schedule: Claude edits, Codex reviews first and at the gate, Claude reviews the rounds between on the changes since the last review. `plainMap(client)` puts one client on every round on the whole tree. `legacyPolicy` is `plainMap` of Codex, and `legacySessionPolicy` is the policy of a session with no `PolicyRecorded`: Claude editing and that map.

[`policy-sources.ts`](policy-sources.ts) holds `PolicySources`, where a setting came from: `default`, `configuration` or `flag`. It is a closed vocabulary in the lint list. `PolicySourceMap` gives the source of each of the six settings, and `SourcedPolicy` pairs a policy with it. `PolicySettings` is what one level gives, each setting an option. `resolvedPolicy(below, settings, source)` lays a level over the one below, field by field: a setting given takes its value and `source`, even when it equals the value below, and one left out keeps both. `plainSettings` is the plain form's expansion. `PolicyRecorded` in [`client-events.ts`](client-events.ts) records the session's `policy` and `sources`, right after `SessionOpened` in the open batch; it needs log format 5. [`next-review.ts`](next-review.ts) holds `NextReview`, what the schedule owes next: `ReviewDue` with a client, a scope and `gateOwed`, or `NoReviewOwed`. `OpenSession` holds `policy`, `policySources` (none, and absent from the encoded state, without a `PolicyRecorded`) and `nextReview`.

In `session.ts`, `SessionOpen` has seven optional fields, the flags of `session open`: `implementer` and `corrector`, each an `EditingClient`, `reviewer`, `firstReviewer`, `betweenReviewer`, `gateReviewer` and `betweenScope`. `Implement` and `Correct` have `client` and `reason`, none by default. The `Review` command has three optional fields, `client`, `scope` and `reason`, each none by default: the flags `--client`, `--scope` and `--reason`. `SessionClose` has `withoutGate`, false by default: the flag `--without-gate`. [`client-pins.ts`](client-pins.ts) (Codex editing slice 2, coordinator ruling) holds `ClientPins`, each client's optional pin, `pinOf`, and `clientsInUse(policy)`: each role with its client, the task reviewer always Codex. `unpinnedInUse` gives the first role whose client has no pin, and the configuration is refused for it; `session open` is refused with `ClientUnpinned` (role and client) when the policy its flags resolve has one (review finding R2 of 2026-12-08). A Codex-only configuration pins Codex alone. [`editing-events.ts`](editing-events.ts) holds `PathsDeleted`, the paths an editing attempt deleted (D3), which needs format 5. `WritablePathsNeedClaude` in [`test-commands.ts`](test-commands.ts) refuses a Codex editor whose test commands name `writablePaths` (D5). In [`profiles.ts`](profiles.ts), `claudeReviewArgv` is the Claude reviewer's argv: the editing argv with `--model` and `claudeReviewModel` (`claude-opus-5-5`) after `--verbose`.

[`launcher.ts`](launcher.ts) holds the record of the process that runs a launch (dogfood-21; the coordinator plumbing design, section 2). `LauncherRecorded` records an `opId`, the `pid` of the `tl` process and `startedAt`, its start in whole epoch seconds (`EpochSeconds`), absent when the one UTC listing taken before the intent's append gave none. It needs log format 4. `LocalZone` and `UtcZone` are the zones a process listing renders start times in. `TimedProcess` is one row of a UTC listing with its start in epoch seconds, and `RecordedLauncher` a launcher whose start was recorded. `startTimeSlackSeconds`, 2, is how far apart two readings of one start may be, in either direction, and still name the same process.

[`await.ts`](await.ts) holds what `tl await` decides with and fails with (dogfood-21 owner rulings 5 to 7). Program's `await-check.ts` waits on an op id of a check (dogfood-26), and `AwaitedResult`, what `tl await` prints, is then the check's end as a `CheckEndRead`, in `CheckEnded`'s shape with the read outcome. A listing that cannot be read refuses that wait with `ProcessListingUnreadable`; it does not count toward `awaitPsFailureLimit`. `awaitPollMillis` is the poll interval, 2,000 ms. `awaitPsFailureLimit`, 5, is how many listings in a row may fail before the wait ends. `maxAwaitTimeoutSeconds` is the longest `--timeout`, 604,800 seconds (seven days). `LauncherReading` is what a timeout reports of the launcher: `LauncherAlive`, `LivenessUnknown` (the last listing failed) or `LauncherUnchecked` (no start was recorded and `--timeout` was given). `WaitState` is where a wait stands between rounds, its failed listings in a row and its last `LauncherReading`; a `ListingVerdict` is the next `WaitState` or `LauncherSeenGone`. The failures are `AwaitStateMissing`, `AwaitOpNotFound`, `AwaitEndedByOwner`, `AwaitLauncherUnknown`, `AwaitNothingRunning`, `AwaitAmbiguous`, `AwaitLivenessUnavailable`, `AwaitLauncherGone` (with `next`, the commands that settle the operation) and `AwaitTimedOut`. [`await-operation.ts`](await-operation.ts) holds the operation awaited, `AwaitedStep` or `AwaitedTaskReview`, and what one read of the log says of its end: `StepEndRead` (its `Intended`, `Finished`, `ReportRecorded` and `ShownCost`), `TaskReviewEndRead`, `OwnerEndRead` or `NoEndRead`.

[`layout.ts`](layout.ts) holds `CanonicalLayout`, the four paths the layout rules compare once every link is resolved, and `LayoutRefused`, which lists each broken rule (batch review B05).

[`test-runs.ts`](test-runs.ts) holds the vocabularies and limits of `tl-test`, the agent's test runner ([the agent-run tests design](../../docs/plans/2026-11-30-agent-run-tests-design.md); dogfood-10). `TestOutcomes` lists the seven outcomes, from `test-passed` to `test-interrupted`. `outcomeExitCode` maps them to 0 to 6 in that order. `TestRefusalReasons` lists why arguments are refused. `testLimits` holds the numbers the plan fixes for time limits, graces, files per run and the printed tail. `TestLaunch` and `TestCommandSpec` give the launch file's shape; no word of a command may be empty. In [`test-holder.ts`](test-holder.ts), `HolderRequest` is the line `tl-test` sends its holder over fd 3. `HolderReport` is a line the holder sends back: `CommandStarted`, `CommandExited`, `CommandSignaled` or `CommandUnstarted`. `EndedRun`, also there, says how a run ended: `RunEnded`, `RunStoppedAtLimit`, `RunStoppedForInterruption`, `RunHolderDied` or `RunGroupSurvived`. `RunEnded` records whether the limit's SIGTERM came first, and `RunStoppedAtLimit` whether it was delivered at all. `RunGroupSurvived` means the holder's exit was never confirmed after SIGKILL. The holder's request and reports and how a run ended are in [`test-holder.ts`](test-holder.ts).

[`test-commands.ts`](test-commands.ts) holds what a launch with test commands shares across layers (dogfood-11). `testPatternOptions` are picomatch's options for the file patterns, moved here so Format and Features use the same ones. `ConfiguredTestCommand` is a `TestCommandSpec` with its `writablePaths` and, since dogfood-32, an optional `example`, which the briefs show and the launch file does not hold. `writableCacheRoots` lists the roots under the home directory a writable path must lie strictly under, and `minimumNodeMajor` is 26. Five typed errors stop a launch: `TestProgramMissing`, `WritablePathRefused`, `NodeUnusable` and `TestLaunchPathRefused` are refusals before admission, and `TestLaunchFilesFailed` is a failure after it.

[`test-file-check.ts`](test-file-check.ts) holds `tl-test`'s check of one file argument on text alone, moved here from Features by dogfood-32 so Format's decoding of a command's `example` and Features' run check share one rule (Format may not import Features). `testFileRefusal` refuses a file that begins with `-` (`leading-dash`, checked first), one that is not a plain path (`not-plain-path`, by `isPlainTestPath`), and one that matches none of the patterns (`no-pattern-match`). The checks are a list in that order, and the first that fails gives the refusal. `compileTestPatterns` compiles the patterns once with picomatch and Domain's options; a pattern picomatch cannot compile matches nothing. `compiledTestPattern` compiles one pattern or gives picomatch's error, and `isTestFlag` says whether a word begins with `-`. Features re-exports the check under its old names.

[`incomplete-review.ts`](incomplete-review.ts) holds `IncompleteReviewReport`, the review `status` shows when its reviewer stopped it (dogfood-32 ruling 4): its operation, the reason's first 300 characters, the recovery, and `findingsFile`, the file that keeps the findings the review reported, none when it reported none (owner ruling R3 of dogfood-33). No event records it.

[`path-containment.ts`](path-containment.ts) holds the containment every refusing check of a launch with test commands uses (owner's ruling R1, correction 3). `liesInIgnoringCase`, `strictlyUnderIgnoringCase`, `sameIgnoringCase` and `beginsWithIgnoringCase` compare paths with letter case folded (`foldedCase`). A path written in another case therefore cannot escape a refusal on a case-insensitive volume. They fail closed: on a case-sensitive volume they may refuse a safe path. `isPlainAbsolutePath` is the stricter plain path, with no `.` or `..` component, that Features and Format share. Text is the first layer. `liesInByIdentity` also decides by file system identity, through an injected `IdentityLookup` that reads a `FileIdentity` (device and inode) with lstat (owner's ruling R2, correction 4). Both are bigints, the exact 64-bit values, since two inodes past 2^53 are equal as numbers (correction 5, F1). A path lies in an area when it, or one of its parents up to `/` (`selfAndAncestors`), has the area's identity. `strictlyUnderByIdentity` is the cache-root allowlist's form, which leaves out the path itself. `liesInByTextOrIdentity` joins the two layers.

[`target.ts`](target.ts) holds `TargetBinding`, the target a state directory is bound to: the project id, the owner's checkout, the supervisor worktree's path and branch name, the ledger file and the attribute allowance (batch review B04). `TargetMismatch` lists each field a configuration changes, and `TargetBindingUnreadable` reports a binding file that cannot be read.
