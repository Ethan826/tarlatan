# Features

Pure decision functions: period membership (`periods.ts`), pacing (`pace.ts`) and the estimate per role and window (`estimate.ts`). They follow design revision 6.1. Later sections cover Part B's decisions and the assisted session's rules. Back to [how it works](../../docs/how-it-works.md).

May import: `domain`.

Features is a pure core layer. It may import Domain and nothing else of ours, Format included, so a decision never depends on how input was decoded or where it came from. A module that needs decoded input declares the fields it reads. The lint table also bars Node and Bun imports. Nothing here reads a clock or a file; the caller passes the wall-clock `now`, the monotonic `nowMono`, the readings and the grants.

Admission is pacing over tarlatan's own records. It bounds tarlatan's launches and reservations given those records. It does not bound the provider's count, a step's real use or the reserve.

## Periods

`currentPeriod(readings, policy)` folds one provider window's readings in ledger `seq` order into a `WindowPeriod`. Only a reading whose reset time is later than the period's by more than `resetTolerance` opens the next period. A usage drop opens nothing, and a reading of an earlier period is set aside. The period keeps the highest reading and the freshest monotonic stamp.

```mermaid
classDiagram
    class WindowPeriod {
        periodSeq
        resetsAt
        highest
        freshest
        drops
        earlier
    }
```

## pace

`pace(input)` returns one of three decisions, each a tagged class. `level(period, counting, window)` is the period's highest reading plus the points of every counting grant for the window. `defaultCap` is `100 - reserve`.

```mermaid
classDiagram
    class PaceInput {
        periods
        now
        nowMono
        policy
        provider
        estimate
        counting
        cap
    }
    class PaceDecision {
        <<union>>
    }
    class Allow
    class Hold {
        windows
    }
    class Unknown {
        windows
    }
    PaceDecision <|-- Allow
    PaceDecision <|-- Hold
    PaceDecision <|-- Unknown
```

`Hold` and `Unknown` each hold the policy windows that lack a usable reading that allows, in policy order.

```mermaid
flowchart TD
    start["PaceInput"] --> perWindow["For each window listed in the provider's policy"]
    perWindow --> any{"Current period?"}
    any -- no --> unusable["Unusable"]
    any -- yes --> usable{"Fresh: same boot as nowMono and at most<br/>freshness old by the monotonic clock;<br/>and resetsAt absent or now before it?"}
    usable -- no --> unusable
    usable -- yes --> fits{"highest + counting grants + estimate<br/>at most cap?"}
    fits -- yes --> allows["Allows"]
    fits -- no --> fails["Fails"]
    allows --> decide{"Judgments for all windows"}
    fails --> decide
    unusable --> decide
    decide -- "any Fails" --> hold(["Hold, windows not Allows"])
    decide -- "no windows listed, or some window not Allows" --> unknown(["Unknown, windows not Allows"])
    decide -- "every window Allows" --> allow(["Allow"])
```

Details the flowchart leaves out:

- With no monotonic clock (`nowMono` none) no window is usable. Until the owner decides how tarlatan reads that clock (O11), every launch is Unknown and needs a waiver.
- A stale reading still raises the period's highest reading.
- A provider whose policy lists no windows is Unknown, never Allow. The default Codex policy lists none until the owner decides how Codex's reset times open periods (O14).
- `pace` builds each window's period from the asked provider's readings only; window names are shared across providers.
- The estimate used at admission is never below `minEstimatePoints` (1 point, owner ruling O15).
- Which grants count is the caller's decision. `pace` keeps only the asked provider's grants and sums each window's points.
- The wall clock enters only through `now < resetsAt`, which tightens as time passes.

## estimate

`estimate(finished, role, policy)` gives, per window, the largest measured increase among the role's last five finished steps. When none of them is measured in that window it gives `initialEstimate`. `measuredIncrease(step, readings, window, policy)` brackets one step: the latest reading at or before its monotonic start and the earliest at or after its monotonic end, both in the step's boot and both with the same reset time. The reading before must be at most `freshness` older than the start and the reading after at most `freshness` newer than the end. Both bracketing readings must be fresh relative to their own step boundary (owner ruling 2026-11-16), so fewer steps are measured. A measured increase is an observation of the provider's count across the step. It is not authoritative per-step usage: readings are whole points, arrive late, and include other use of the account.

```mermaid
classDiagram
    class StepSpan {
        role
        startMono
        endMono
    }
    class FinishedStep {
        role
        increase
    }
```

## Grants, holds and scheduling

Part B's first milestone adds these pure modules. Each folds the project log or reads a ledger snapshot, and none reads a clock:

- [`counting.ts`](counting.ts): which grants count, with the retirement rule injected (`ownerOnly` is choice 1).
- [`settle.ts`](settle.ts): the settle step, which cancels orphan grants and charges finished steps at their estimate, and `ownerSettle` for `ledger settle`. A step that has no `Finished` but has the owner's `StepEndedByOwner` for that step and grant is charged at its estimate too, at the attestation's time, whether it launched or not (`ChargeFromOwnerEnded`). Such a step is no longer in flight.
- [`binding.ts`](binding.ts): the ledger binding check at startup.
- [`holds.ts`](holds.ts): the holds left by the log and their release rules, and `quotaReleased` for readings.
- [`waiver.ts`](waiver.ts) and [`spend-down.ts`](spend-down.ts): armed waivers, the active spend-down and the cap it sets. `unusedWaivers` names the armed waivers an attempt expires: every one its `Intended` does not name, so all of them for a refused attempt.
- [`review-queue.ts`](review-queue.ts): the review queue, its bound and unwinding.
- [`backlog.ts`](backlog.ts): pre-approvals and the approval each tranche starts under.
- [`schedule.ts`](schedule.ts): the next step, ordered by provider reset time (an invented heuristic, flagged in the design).

## Worktree startup check

[`worktree-check.ts`](worktree-check.ts) holds `checkWorktree`, which decides whether the recorded path is listed on `refs/heads/<branch>` and locked, and whether a directory is present there with the recorded git directory and common directory. A listed registration alone does not show that the worktree exists. It returns the entry, or `WorktreeCheckFailed` with each condition that failed. It judges the raw reading: nothing or a file at the path means no directory is present, and an identity command that reported no repository there does not identify the worktree. An identity command that git could not complete never reaches this judgment. A path that is not listed is reported alone, a missing directory is not also reported as the wrong identity, and a detached entry is not on the branch. Paths compare exactly. A recorded worktree with an empty field returns `WorktreeRecordInvalid` instead of throwing.

[`worktree-created.ts`](worktree-created.ts) holds `checkCreated`, run after `git worktree add`: the new worktree's top level must be the requested path with symlinks resolved, and HEAD must be `refs/heads/tarlatan/<name>`. Otherwise it returns `WorktreeNotAsCreated` with both sides.

[`attribute-sources.ts`](attribute-sources.ts) holds `checkAttributeSources(reading, allowance)` (plan B11c, option A). It never interprets a declaration, and the only path it compares is the root `.gitattributes`. Four conditions must hold for a revision and repository to pass. Every `.gitattributes` entry is a regular blob of blank and comment lines. `<commonDir>/info/attributes` is absent or an empty regular file. `git config --get core.attributesFile` exited 1. `git config --get-regexp '^includeif\.'` exited 1, so the config holds no conditional include (option R). A blank line holds only spaces and tabs and at most a final CR; a comment line starts with `#` at its first character. Anything else, and a symbolic link or other kind of entry, is a refusal. A failed read is never a pass. When every refusal is a failed read, the check fails with `AttributeSourcesUnread`, which lists each failed read with its diagnostic; when any source that was read is refused, it fails with `AttributeSourcesRefused`, which lists the failed reads beside the refusals (owner ruling on B11c and R01, 2026-11-20). The one exception is the allowance (owner decision M09, option a): a line of the root `.gitattributes` also passes when it equals one of `allowance.rootLines` byte for byte once its `\n` and one CR before it are removed. A last line with no `\n` keeps its CR. The allowance never applies to a nested `.gitattributes`, to `info/attributes`, to the setting or to a conditional include, and `noAttributeAllowance` leaves option A unchanged. `AttributeSourcesRefused` lists each refusal with its source, its path and its line number where there is one. `isAttributesEntry` and `isRegularBlob` tell Program which entries to read.

[`worktree-precheck.ts`](worktree-precheck.ts) holds the creation prechecks over raw results. `requireAbsolute` refuses a path that does not start with `/`, before any git command. `refuseExistingBranch` reads the branch probe's exit code: 0 means the branch exists, 1 means it does not, and anything else is a failed command. `refuseExistingPath` refuses anything `stat` found at the path. The path is refused only if it exists when this check runs. An empty directory that appears before `git worktree add` may still be accepted by git, and no lock prevents that.

## Assisted session

These modules decide the assisted session's commands (plan "Assisted cycle", slices A1 and A2). They read the project log and the facts Program observes; none reads a clock, a file or a process.

[`session.ts`](session.ts) holds `foldSession`, which folds the log into the current session's state (Domain's `session-state.ts`) and the waiver armed for each provider. One session is open at a time, events that name another session are ignored, and only a log event changes the state. Within an open session an incomplete attempt outranks a rejection, and a rejection outranks the attempt at the line's position. With no incomplete attempt and no rejection, the state is `AwaitingHandoff` after the attempt at the position, or `OpenNoAttempt` when the position is the open. The fold steps the session's line with every event and takes from it the corrections counted, the reviewed tree and the position; an attempt a retry withdrew is never incomplete. It also keeps the restore the session is held by, `heldRestore`: a `RetryRequested` or `BackUpRequested` with no result, or whose last result is incomplete or unverified (dogfood-8b). `BackedUp` clears any rejection.

[`session-line.ts`](session-line.ts) holds the session's line (v0.2.0 design, "The session's line"; dogfood-8b). `stepLine` folds one event of the open session and `lineOf` the whole log. An attempt's parent is the position when its `Intended` was appended. The position is the last finished attempt, except that `StepRetried` puts it back where the withdrawn attempt started and `BackedUp` moves it to its target. `currentLine` is the chain of parents from the position to the open; `supersededAttempts` are the finished attempts off it; a withdrawn attempt is on no line. `correctionsCounted` counts the corrections on the current line, every unfinished one not withdrawn, and those a `BackedUp` with `keepCount` superseded, each decided by the first back-up that supersedes it. A review's tree is the tree of the reviewer's `HandoffApproved` just before its `Intended`; `reviewedTreeOf` gives the tree of an unfinished review launched from the position, or else of the nearest review at or before the position on the line. `backUpTargets` gives the open and every usable finished attempt on the current line. `lineReport` is the line as status shows it. [`session-attempts.ts`](session-attempts.ts) records each attempt's first `BriefRecorded` for the open session, its first `Launched`, first `Finished` and the owner's first attestation for its grant, so a later duplicate changes nothing. The fold also keeps the session's rulings in order, each usable review's `FindingsRecorded` and each `FindingOverruled` (v0.2.0, dogfood-6b). A ruling that a later `RulingAdded` supersedes is marked with that ruling's id. It keeps each `RoundsGranted` that names the open session too, as its count and note (dogfood-7).

[`rulings.ts`](rulings.ts) answers questions about them. `nextRulingId` gives `R` and one more than the number of rulings so far; an overrule's ruling counts. `rulingOf` finds a ruling, and `recordedFindings` and `recordedFinding` read what a review recorded. `isOverruled`, `everyFindingOverruled` and `someFindingOverruled` take a finding's review and its id together, since ids repeat across reviews. `overruleText` gives the text of the ruling an overrule adds. An overrule stands once recorded; superseding its ruling changes only what the briefs show. [`session-phases.ts`](session-phases.ts) answers the questions the command rules ask of a state, such as whether a usable review awaits its close. `awaitsUnconverged` holds when a review that asked for changes awaits its handoff and not every one of its recorded findings is overruled (a review with none recorded included); with `awaitsClose` it splits every such review, so exactly one of the two holds.

[`command-rules.ts`](command-rules.ts) holds `allowed(command, state, checks)`, the plan's prerequisite matrix. It returns `Allowed`, or `Refused` with every reason that applies (the tagged reasons of [`command-refusals.ts`](command-refusals.ts)), so the owner sees all of them at once. Program observes the facts in `CommandChecks`: whether the lock is held, the worktree check, the worktree's HEAD if one was read, the launched client's version pin, the holds in place and the snapshot taken for the command. Each command checks only its own prerequisites:

- `status` always runs, and every other command needs the lock.
- `session open` is refused while a session is open, when the worktree check fails, or while any hold other than a quota hold is in place.
- A launch (`implement`, `review`, `correct`) needs the right state, a passing worktree check, a HEAD that is still the open session's base, a matching pin and no hold blocking its provider other than a quota hold. A HEAD read that differs from the base is `HeadMoved`, which names both (owner ruling of 2026-11-23); `movedHead` in `command-refusals.ts` decides it, and `status` uses it for its finding. A command that read no HEAD passes this rule.
- `review` and `correct` also need intact reports, the owner's `--attest` and a snapshot that passed the raw checks. For `correct`, the snapshot must be the reviewed tree, and the session's corrections must be below its correction limit, `correctionLimit`: two (`maxCorrections`) plus the counts of the session's grants (v0.2.0, dogfood-7). At the limit `correct` is refused with `CorrectionsExhausted`; its fields are the corrections and the limit, and `rounds grant` lifts the limit.
- `review` may also run again while a review that asked for changes awaits its handoff and at least one of its recorded findings is overruled (`awaitsReReview`); its snapshot must then be the reviewed tree, as for `correct`.
- `reject` needs a usable attempt awaiting its handoff, and `step-ended` an incomplete attempt of the open session with that attempt's grant, attested once.
- `ruling add` needs an open session with no incomplete attempt; a `--supersedes` must name a ruling of this session (`RulingUnknown`) not already superseded (`RulingSuperseded`). `overrule` needs a review that asked for changes awaiting its handoff, a finding that review recorded in its `FindingsRecorded` (`FindingNotRecorded`, also for a review with none, as one run before dogfood-6) and not already overruled (`FindingOverruledAlready`). `rounds grant` needs an open session with no incomplete attempt, and is refused with `RoundsLimitUnsafe` (the rounds already `granted` and the grant's `count`) when `maxCorrections` plus the session's granted rounds plus the count would pass `Number.MAX_SAFE_INTEGER`, so every correction limit is exact. That bound is technical; there is no product cap on rounds. A log edited by hand can still hold grants past it, so `correctionLimit` saturates at `Number.MAX_SAFE_INTEGER` and the refusals whose fields include the limit stay valid.
- `session close --abandoned` needs an open session with no incomplete attempt, and `--interrupted` the `Interrupted` state. `--finished` needs a review with no changes requested, or one that asked for changes with at least one recorded finding and every recorded finding overruled, never an unusable review. It also needs the attestation, a HEAD still on the session's base and a snapshot equal to the reviewed tree.
- `session close --unconverged` (v0.2.0, dogfood-7) needs `awaitsUnconverged` and the session's corrections at its limit. Below the limit it is refused with `CorrectionsRemain`, whose fields are the corrections and the limit.
- `retry` (dogfood-8b) needs `Interrupted` with exactly one ended attempt, the owner's `--attest`, a passing worktree check and that attempt's `SnapshotKept(KeptAtStart)`, which Program reads from the log and passes as `keptStart`; without one it is refused with `NoKeptStart`.
- `back-up` (dogfood-8c) judges its rules in turn, each only once the one before it passes, so each refusal stands alone. First comes the lock: without it, `back-up` is refused with `LockNotHeld` alone, even while a restore is held. Then the hold: only its own held request with the same target and `keepCount` lets it run. Then an open session with no incomplete attempt (`OpenNoAttempt`, `AwaitingHandoff` or `Rejected`), and a target among `OpenSession.backUpTargets`, otherwise `NotABackUpTarget` (a superseded, withdrawn, unusable, unfinished or unknown attempt). Then the owner's `--attest`, a passing worktree check, and the target's tree kept, otherwise `NoKeptTree`. That tree is a review's `SnapshotKept(KeptAtStart)`, the tree it was given, another attempt's `KeptAtEnd`, or the session's `KeptAtOpen`. Program reads it from the log with [`kept-trees.ts`](kept-trees.ts) and passes it as `keptTarget`.
- While a restore holds the session, every command but `status` is refused with `RestoreHeld`, whose field is the request. The same command may run again (for `back-up`, with the same target and `keepCount`), and one close: `--interrupted` while a retry is held, `--abandoned` while a back-up is.
- `reject`, `step-ended`, `--abandoned`, `--interrupted`, `--unconverged`, `ruling add`, `overrule` and `rounds grant` never refuse a moved HEAD.
- The rules of `retry` and `back-up` do not refuse a moved HEAD either, but the restore's pre-check that runs after them does. When HEAD differs from the session's base, Program appends nothing and fails the command with `RetryRefused` or `BackUpRefused`, whose field is the pre-check's `RestoreRefused`. The owner puts HEAD back on the base and runs the command again, or closes the session, with `--interrupted` after a retry or `--abandoned` for a back-up.

[`kept-trees.ts`](kept-trees.ts) (dogfood-8c) reads the kept trees from the log. `isKeptAt` says whether a `SnapshotKept` keeps a given session's tree at a given point; a snapshot of another session never counts. `back-up`'s lookup, `retry`'s and status's `noKeptEndTree` all ask it. `backUpPoint` names the point a back-up target restores, and `backUpKept` finds its snapshot. `targetsWithoutKeptTree` lists the back-up targets whose restored tree `backUpKept` does not find, which status shows as `noKeptBackUpTree`.

`command-rules.ts` also exports `logRefusals`: the reasons the rules refuse a command from the log and the owner's options alone, before its worktree check is judged. For `back-up` these are its hold, state, target and `--attest` rules, judged in turn; for every other command there are none. Program checks them before it runs a worktree check that could fail to run, so such a failure never hides a refusal the log already decides.

So `status`, `step-ended` and `close` stay reachable when the worktree, a client or a file is broken. A quota hold of the launched provider does not refuse a launch; `Allowed` then has `waiverStep` set, and the launch goes to the waiver step.

[`launch-facts.ts`](launch-facts.ts) supplies three of those facts. `pinMatches` is true only when the version command exited 0 and its trimmed output equals the pin exactly. `holdsInPlace` drops each quota hold that readings release. `quotaHoldFor` builds the quota hold that pacing's refusal records.

[`step-outcome.ts`](step-outcome.ts) classifies an attempt from the leader's exit and the decoded client events, never from the client's prose. A leader ended by a signal is `Crashed`. Otherwise a stream line that Format found malformed (a line that is not JSON or not an event object, or an outcome-bearing event that did not decode) makes the attempt `Unclassified`. Claude's `error_max_turns` result is `MaxTurns`. A clean run (exit 0, and Claude's `success` result with `is_error` false, or a completed Codex turn with no failure event, as Format reports them) is `Success`, except for a reviewer, whose findings block decides: an empty list is `Success`, a non-empty one `ChangesRequested`, and a missing or malformed block `Unclassified`. Everything else is `Unclassified`. Nothing yet shows how either client reports a rate limit, a failed login or a denied permission, so `RateLimited`, `AuthFailed` and `PermissionDenied` are never produced here. `usable(role, outcome)` says whether the session may go on: `Success` for the implementer or corrector, and `Success` or `ChangesRequested` for the reviewer.

[`snapshot.ts`](snapshot.ts) holds `judgeSnapshot`, the raw checks over a staged tree's entries and what Runtime found at each path. Modes 100644 and 100755 need a regular file whose executable bit matches and whose bytes have the entry's blob id; mode 120000 needs a symbolic link whose link text has it. Any other mode, a gitlink included, is refused whatever is on disk. It lists every mismatch in tree order, so a conversion git applied while staging, such as `core.autocrlf`, or a change after staging is refused instead of reviewed. `reviewCurrent` treats a review as current only when the fresh snapshot is the reviewed tree.

[`kept-refs.ts`](kept-refs.ts) holds what status shows about snapshots kept by ref (dogfood-8). `pointOfRef` reads the point a ref's name stands for by the writer's segments, none for any other shape. `withUnresolvedRefs` joins git's listing with each loose ref it did not list, as an `UnresolvedRef`, in name order (review 2 F2). `unlistedLooseNames` gives those loose names, which Program checks with `git check-ref-format` first. `withUnresolvedRefs` also leaves out a name that is not a kept ref's name, such as one holding a newline, and never throws (review 3 F4). `entryOfNamed` turns one ref `for-each-ref` named with its id into its entry from the per-ref lookup: an `UnresolvedRef` that keeps the listed id when the object is missing (dogfood-8a4 F1), or a `ListedRef` with the tree its own commit records, none for a tree, a blob or a tag.

`resolvedLooseRef` lists a loose name `for-each-ref` omitted that git still resolves by name, with its object and, for a commit, its tree (review F3B). `liesUnder` tells whether a ref lies under a prefix once both are normalized as paths, and `looseDirectoriesOf` names the directories from `refs/tarlatan` down to a ref's own, which the close checks for symbolic links before it deletes anything (review F3A). `guardedDirectoriesOf` puts the refs directory itself in front of those directories, with no directory twice (review F4A). `reflogDirectoriesOf` names the same directories under `logs`, `logs` itself first, since git unlinks a ref's reflog before it deletes the ref (review F5D). `namesAsWritten` tells whether a path names the recorded common directory as written, one trailing slash aside, and refuses any `.` or `..` segment (`hasDotSegment`). `isLinkedGitDirOf` tells whether a git directory is `<commonDir>/worktrees/<name>` as written, the one place the `commondir` text `../..` (`linkedCommonDirText`) leads back from (review F5A).

`listingGap` says why a listing may be incomplete (review 3 F3). On the files backend it is complete. On any other ref storage, such as `reftable`, git documents no listing of a ref that resolves to no object, so a dangling symbolic ref may be missing.

`keptRefsBySession` groups the refs by session id, shows an unresolved one with no tree, and marks a ref an orphan when no `SnapshotKept` in the log names it. `attemptsWithoutEndTree` names every attempt of the open session with no kept end tree: finished, interrupted, attested ended by the owner, or still running.

[`restore.ts`](restore.ts) holds the restore's pure pre-checks (dogfood-8; the oracle's `precheck`). `differingIgnoreFiles` names every `.gitignore` that differs between the worktree's snapshot and the target. Each one of either tree is compared with the entry at exactly the same path in the other. It differs when that entry is absent or another blob or mode, so an unchanged spelling never hides a changed one (review 3 F1). `ambiguousIgnoreFiles` gives the `.gitignore` paths of one tree that share their key with another; the restore refuses them.

`selfIgnoredIgnoreFiles` names the ignored files that are `.gitignore` files themselves, which no snapshot holds. `collidingIgnoredFiles` names the ignored files that `read-tree --reset -u` would remove without aborting: one whose own path is any entry of the target, a tree included, or one with a proper ancestor that is a non-tree entry of it. Each judgment compares paths under a `PathKey` the caller passes: `normalizedPathKey`, the path's Unicode canonical composition (NFC), or `caseFoldedPathKey` when the worktree's `core.ignorecase` is true. The second is a full fold of the NFC form: upper case, then lower case, composed again. It gives `σ` the key of `ς`, and `ß` the key of `ss` (review 3 F2). So an ignored `E/keep.log` collides with a target file `e` under the second, and an ignored file in a directory spelled with a decomposed `é` collides with a target file spelled with a composed one under both (owner ruling R2 on review 2 F1).

[`snapshot-preflight.ts`](snapshot-preflight.ts) holds the preflight's decisions, made before anything is staged (review finding B08, M14). `baseGitlinks` lists every gitlink of the base tree. `coverageOf` builds the coverage from the base tree and git's ignored listing: every base path and each directory above it is kept, whatever the ignore rules say. `walkSteps` decides, for one listed directory, what the walk does next. Below the top level, a `.git` entry of any kind makes the directory a `NestedRepository`, and the walk goes no further. Otherwise each subdirectory is walked, each special file becomes a `SpecialFile` finding, and regular files and links need nothing. A step asks `git check-ignore` first unless its path is kept. A subdirectory that git did not list as ignored is walked without asking, since git's listing only says where to ask.

[`process-evidence.ts`](process-evidence.ts) holds `processEvidence`, which reads a decoded `ps` listing against the leader `Launched` recorded. The leader counts as listed only with its recorded start time, since the system reuses process ids; members are the processes in the recorded group. The result is advisory and proves nothing.

[`client-environment.ts`](client-environment.ts) holds `clientEnvironment`: the parent's environment minus every variable whose name starts with `GIT_` (decision P2), so tarlatan's own git settings cannot redirect a client's git commands. The implementer and the corrector get exactly that. `reviewerEnvironment` is the reviewer's (dogfood-9 owner ruling 3): the client environment minus every variable whose name starts with `CODEX_` or `OPENAI_`, with `HOME` and `CODEX_HOME` set to the provisioned Codex home whether or not the parent had them. Nothing else changes.

[`codex-home.ts`](codex-home.ts) holds the reviewer's checks (dogfood-9). `judgeCodexHome` passes the Codex home only when each of `codex-home`, `home/` and `codex/` is a real directory (a symbolic link fails) owned by tarlatan's user with mode exactly 0700. The home must also hold none of Domain's forbidden entries. The mode includes the set-user-id, set-group-id and sticky bits, so 01700 is refused. Their other entries, Codex's own files among them, are allowed. Anything else is refused with every reason, a directory that was not inspected because the one above it is not a real directory included. A forbidden entry that could not be inspected is refused too, with its own reason: it is named as uninspected, with the failure. Git's home judgment is not reused, since it refuses any directory that is not empty. `judgeCodexHomeBeforeCreation` judges what already exists, with a missing `home/` or `codex/` not counted as a reason, and `directoriesToCreate` lists the missing ones. So Program refuses a home before it creates anything in it. Both judgments take why Program could not create a directory it tried to create (`CodexHomeCreation`; status passes `nothingCreated`). When the reading after the attempt still refuses that directory, the failure follows its other reasons as `could not be created: <message>`, so a read-only file system or a denied write is named in the refusal (finding D9-REVIEW-19). A directory that is usable despite a failed creation gets no such reason. `loginPresent` is true only for a regular file that is not a link and has no other hard link, so a FIFO, a socket, a login seen through a link or one that shares its file with the owner's `auth.json` through a second hard link is missing. `requireVerifiedPin` refuses a configured Codex pin other than the verified version with `CodexPinUnverified`.

[`review-rollout.ts`](review-rollout.ts) decides which rollout a review records (dogfood-9 owner ruling 8). `singleThread` takes every `thread.started` the stream holds and passes only one distinct id; none, two, or one that did not decode is a reason. `singleRollout` passes only one path whose name is `rollout-<anything>-<id>.jsonl`. `reviewRollouts` lists each review of the open session with the last rollout event batch F recorded for it, if any, for status.

## Production boundaries

[`git-home.ts`](git-home.ts) holds `judgeGitHome` (batch review B02). Git's `HOME` passes only when it is a directory and not a symbolic link, tarlatan's user owns it, its mode is exactly 0700 and it is empty. Anything else is refused with every reason. An absent path is refused too, because Program judges only after creating it.

[`store-directory.ts`](store-directory.ts) holds `judgeStoreDirectory`, which decides what a command that writes state does with the state directory or the ledger directory (dogfood-1 finding). When nothing is at the path and its parent is a directory, the answer is `CreateStoreDirectory`. A real directory gets `UseStoreDirectory` whatever its mode. Program judges the resolved path, so a symbolic link to a directory was already followed (owner ruling, dogfood-2). A missing parent is refused with `StoreDirectoryParentMissing`. That error records the directory and its parent. A parent that is the other configured store directory, still to be created by the same command, counts as present, so a ledger directory directly inside a missing state directory is created after it (owner ruling F12, dogfood-2). A path that is not a directory or cannot be read is refused with `StoreDirectoryRefused`, which records the path. `judgeCreatedStoreDirectory` judges a creation and the path after it. A mode that `chmod` could not set is refused whatever the path holds. When `mkdir` failed, a directory that another command made first is used, and a path that is still empty is refused with the failure. `judgeExistingStoreDirectory` runs before an owner exit reads the binding. It refuses only an entry that is there and is not a directory.

[`layout.ts`](layout.ts) holds `checkLayout` (batch review B05). The state directory and the supervisor worktree must lie outside the owner's checkout. The owner's checkout, the state directory and the ledger directory must lie outside the supervisor worktree, which is the one place a client may write. `isWithin` compares whole path components, so `/a/bc` is not inside `/a/b`. The state directory may hold the supervisor worktree, as the design lays it out.

[`test-arguments.ts`](test-arguments.ts) holds `tl-test`'s checks on text (dogfood-10; D1, F1, A12). `checkEntryArguments` reads the launch path, the name and the files. It refuses any later argument that begins with `-` as `extra-flag`. A missing name is `no-arguments`. `checkTestArguments` refuses an unknown name, no files, or more files than the command's `maxFiles`. Then it checks each file with `testFileRefusal`. A file that begins with `-` is `leading-dash`, and that check comes first. A file that is not plain is `not-plain-path` (`isPlainTestPath`). A file that matches no pattern is `no-pattern-match`. A later component may begin with `-`. `compileTestPatterns` compiles the patterns with picomatch. With its options a wildcard never matches a dotfile. Braces and extended globs are plain text. A pattern picomatch cannot compile, such as one longer than 65,536 characters, matches nothing instead of throwing. `uncompilablePattern` reports the first such pattern with its command, and Program refuses that launch as DID NOT START (correction 2, F3). `commandEnvironment` builds the command's environment. It starts from `tl-test`'s own and drops every `NODE_*` and `BUN_*` variable. Then it adds the launch's `env` and points `TMPDIR`, `TMP` and `TEMP` at the run's directory. `clientScratchRole` returns the role of the first real path that lies under `/private/tmp/claude-`.

[`test-launch.ts`](test-launch.ts) decides a launch with test commands (dogfood-11). `checkWritablePaths` takes the real-path lookup as an argument. Each entry must lie strictly under `~/.cache`, `~/Library/Caches` or `~/.bun/install/cache` as written, and its real path strictly under the same named roots under the home directory's real path. A root's own real path is never trusted, so a child of a `~/.cache` that is itself a link to `~/.claude` is refused. It returns the real paths. A root itself, a link that leaves the roots, and a path outside the roots whose real path is inside are refused with `WritablePathRefused`. `programCandidates` lists where preflight looks for a program: an absolute path as it is, a path holding `/` under the worktree, and a bare name in each `PATH` directory. A relative `PATH` entry such as `node_modules/.bin` is resolved from the worktree, and an empty one is the worktree, as the Bash tool, which starts there, resolves them; nothing is resolved from tarlatan's own working directory (correction 2, F3). `nodeCandidates` looks for `node` in each `PATH` directory as tarlatan itself would find it: a relative entry such as `tools/bin` is resolved from tarlatan's own working directory, and an empty one names that directory (correction 3, F3). The Node found is refused before its version is read wherever `launchPathRefusal` refuses it, the worktree included. `nodeVersionVerdict` accepts `v26` and later. `launchPathRefusal` refuses Node, `tl-test`'s script, tarlatan's root or the state directory when one is unplain or lies in the worktree, under `/private/tmp/claude-`, or in a path the sandbox may write. It also refuses a scratch directory that overlaps the worktree, lies in the client's area, or lies in the state directory or tarlatan's root, and a worktree or a `writablePaths` path in the state directory or tarlatan's root. A worktree under `/private/tmp/claude-` is refused too, by the rule `tl-test`'s runner applies, since every test command there would be DID NOT START (correction 2, F1). The profile denies writing those two, and the denial would cover the worktree or beat the grant. Every containment in these refusals, and in `clientScratchRole`, ignores letter case (Domain's `path-containment.ts`; owner's ruling R1, correction 3, F1). On a case-insensitive volume `/Users/o/WT/bin` is a directory in `/Users/o/wt`, so it is refused. On a case-sensitive volume a safe path may be refused too. `checkWritablePaths` recognizes a cache root in any case, but a path lies under a root only with the root's case kept, so both directions refuse. Text is the first layer only (owner's ruling R2, correction 4, F1). On macOS, `/System/Volumes/Data/Users/o/wt` is the same directory as `/Users/o/wt`. The real-path walk keeps both spellings. So every refusal in `launchPathRefusal` also compares file system identity through the injected `identityOf`. Lstat reads the candidate and each parent up to `/`. The candidate lies in an area when one of them has the area's device and inode. `LaunchPaths` also holds the client's own area, `clientAreaOf(uid)` (`/private/tmp/claude-<uid>`), compared by identity when it exists. `checkWritablePaths` takes the same lookup. It accepts a real path only when a parent has the device and inode of a cache root under the home directory's real path. Each root is read without following a link at it. The path itself may not have a root's identity. [`client-environment.ts`](client-environment.ts) adds `testingEnvironment`, the editing environment with `BASH_DEFAULT_TIMEOUT_MS=600000` and no `BASH_MAX_TIMEOUT_MS`, used only with test commands. It also adds `withoutRuntimeSwitches`, the environment Node's version is read with.

[`test-outcome.ts`](test-outcome.ts) chooses a run's outcome (C7, A9, A11). `classifyRun` puts INTERRUPTED first. TIMED OUT follows when the limit's SIGTERM was delivered before the end was learned; when it could not be delivered, the holder was gone. Then comes KILLED for a holder that died with no end reported, and KILLED naming the group when the holder's exit was never confirmed. A command a signal ended is KILLED too, with the signal. Exit 0 is PASSED, and any other exit is FAILED. An exit above 128 also shows the signal it may stand for, named by the platform's signal numbers that Runtime passes in, so exit 152 shows SIGXCPU (correction 2, F5). `unprintedExitCode`, 74, is the exit code when the result line is not delivered to stdout (R4). `refusedVerdict`, `didNotStartVerdict` and `interruptedVerdict` give the other lines. `unlessInterrupted` lets an interruption replace any of them. `printedTail` and `printedLine` are the two parts `tl-test` prints in turn, so Program reads the verdict only after the tail was taken (correction 3, F3). `printedText` joins them.

[`test-tail.ts`](test-tail.ts) holds `outputTail`, the tail as printed (A9). It keeps the output's last 60 lines and prints every control or format character as `?` (review F7). Carriage returns and escapes are control characters; bidirectional overrides are format characters. The line and paragraph separators print as `?` too. Printable non-ASCII text, private-use glyphs such as a prompt's Powerline symbols included, prints as it is (R3(b), correction 3 F6). It prefixes each line `| `. The printed tail fits in 16 KiB of UTF-8 with its prefixes and line breaks. The first line kept is cut at its start when it does not fit whole.

[`target-binding.ts`](target-binding.ts) holds `compareTarget` (batch review B04). It compares every bound field of the configured target with the recorded binding and lists each difference, recorded value first.
