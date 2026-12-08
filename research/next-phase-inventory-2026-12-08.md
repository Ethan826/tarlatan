# Where `tl next` and the commands disagree (2026-12-08)

An inventory made for owner ruling R9 of dogfood-27 (`next` reports what
the command reports, phases included), after gate 4 of dogfood-27 found
two more cases. Read-only research by an Opus agent over `assisted` at
74e8d3c. The coordinator spot-checked #5 (`codexReviewer` in
`src/program/review-clients.ts` has `verified` and `prepare`, which `next`
does not model) and #7 (`close --finished` reads HEAD itself through
`headRead` in `src/program/handoff.ts`, while `next` uses status's
worktree-check HEAD). Both hold. Paths are under `src/`.

## How `next` judges

One sequence for every command (`program/next-checks.ts:58-77`,
`program/next.ts:171-191`): when `runsLogPhase` and `logPhaseRefuses`
(`next-checks.ts:104-129`), the rules on the presumed checks alone;
otherwise `allowed` over status's observations (HEAD from the worktree
check, the pin, holds, reports and briefs, kept trees); then, for a Codex
`implement` or `correct` only, the Codex editor's refusals after the
rules' (`next-editor-checks.ts:33-64`, `features/next-editor.ts`).

## What each command does, in order

| Command | The command's sequence | Where `next` differs |
|---|---|---|
| implement, correct (`attempt.ts`) | construction (target, git home, ledger; `facade/cli.ts:234`), lock (`:114`), log phase (`:188`), settle (`:189`), the editor's pin (`implement.ts:120`, `correct.ts:156-160`), for correct reports and briefs, holds, worktree and pin readings (`attempt-checks.ts:36-44`), first check (`:209`), snapshot (`:211`), check with it (`:212`), the task file (`implement.ts:143`) or findings and patches (`correct.ts:179`), the editor's preparation (writable paths, Codex home and login, test launch, profile; `codex-editing-launch.ts:71-86`), admission (`:150`) | rules, then the pin, writable paths and home or login appended; nothing between them modelled |
| review (`review.ts`) | construction, lock, log phase, settle, the reviewer's pin (`:183`), the since-last findings copy (`:185`), reports and briefs (`:189`), observations, first check, snapshot, check, the reviewer's preparation (Codex home and login; `:113`), admission | no reviewer checks; the client is Codex when no review is scheduled |
| close --finished (`handoff.ts`) | construction, `waiverNoteOf` (`:137`), lock, log phase (`:173`), settle (`:178`), first check with no HEAD (`:179`), `readHead` (`:181`), check with HEAD (`:184`), snapshot (`:185-186`) | after the log phase, status's HEAD from the worktree check |
| task review (`task-review.ts:183-186`, `:119-124`) | task file, configuration, the review pin (before the lock), git home, lock, the pin again (`task-review-checks.ts:40`), `requireUnheld` on presumed checks (`:43`), worktree and pin readings, rules (`:51`), the uncommitted read (`:57`), the login (`task-review.ts:123`) | not a log-phase command in `next`; no pin, home or login |
| retry, back-up (`restore-command.ts:60-86`, `restore-admission.ts:131-140`) | construction, lock, `requireUnheld`, `requireFromLog` (presumed, real `--attest`, kept trees), worktree reading, rules, back-up's admission snapshot, `restorer.precheck` | not a log-phase command in `next` |
| check (`check-admission.ts:54-120`) | lock, phase 1, listing, phase 2, worktree reading, phase 3, snapshot | phases inside `allowed` (`command-rules-check.ts:61`): agree |
| reject, ruling add, overrule, rounds grant | construction, lock, `requireAllowed(ownerChecks)` | agree; no rule reads an observation |
| step-ended, task ruling add, close --abandoned, --interrupted, --unconverged | exit construction, lock, rules (the closes: `requireUnheld`, settle, rules; `session.ts:121-123`) | agree |

## The divergences (V: the verdict itself can differ)

1. close --finished: `WrongState` at the first check, which has no HEAD;
   `next` adds `HeadMoved` (dogfood-27 gate 4, F1). Reasons only.
2. Codex implement or correct: `CodexPinUnverified` stops the command
   before the rules; `next` lists the rules' reasons, then the pin, then
   the preparation's (gate 4, F2, wider than found). Reasons only.
3. Codex implement or correct: with the pin verified, a first-check
   refusal stops the command; `next` appends `WritablePathsNeedClaude`
   and the home or login refusal, checked only after the snapshot.
   Reasons only.
4. Codex implement or correct: the preparation stops at its first
   failure; `next` lists several. The task file and the findings and
   patch reads before it are not modelled. Reasons only.
5. **V.** Codex review: the reviewer's pin, home and login are not
   modelled; a review `next` calls allowed can fail. Status already
   reports the review pin (`reviewProfile.matches`,
   `status-fields.ts:202`).
6. **V.** Task review: the pin (`requireVerifiedPinIn`, before even the
   hold) and the login are not modelled.
7. **V.** close --finished reads HEAD itself; `next` uses the worktree
   check's HEAD, which is none when identification fails, the check
   cannot run, or git's home is refused and the check skipped. In
   AwaitingClose `next` can say allowed where the command reports
   `HeadMoved` or a git failure.
8. Task review under a hold: the command reports `RestoreHeld` alone;
   `next` adds `WorktreeCheckFailed`, `PinMismatch` and `HeldBy`. Reasons
   only.
9. Retry under another command's hold: likewise, `next` adds
   `WorktreeCheckFailed` (back-up judges in turn, so it agrees). Reasons
   only.
10. **V.** Construction: `production` fails before the lock with
    `TargetMismatch`, `LayoutRefused`, `GitHomeRefused` or a ledger open
    failure, while status runs on the recorded target and skips the
    worktree check. Owner commands and close --finished can show allowed
    and then fail.
11. **V.** Other failures that stop a command and that `next` does not
    model: `restorer.precheck`; the Claude editor's preparation (test
    launch, `ProfilePathUnsafe`, `CheckCommandRefused`); review's
    since-last findings copy; correct's `BriefTooLarge`.
12. Every command that reads the worktree: `WorktreeCheckUnrun` or
    `AttributeSourcesUnread` is a failure, which status shows as
    `WorktreeCheckFailed` (plus `HeadMoved`). Blocked either way; the
    reasons differ.
13. Review with no review scheduled: `next` uses Codex
    (`legacyPolicy.gate`, `next-checks.ts:177`), the command the policy's
    gate client. The state refuses anyway. Reasons only.
14. The log phase (fixed in dogfood-27): implement, correct, review and
    close --finished agree; it does not cover 8 or 9.

## Presumed or unmodelled observations

Presumed on purpose: the lock, `--attest`, the snapshot (`SnapshotRefused`,
`Drift`, `TreeChanged`, back-up's admission snapshot) and `--waive`.
Unmodelled, with no ruling either way: settle and ledger failures and
admission refusals other than `QuotaHeld`; file reads (task file,
findings, patches, handoff text, the since-last copy, brief size); the
Codex review and task-review pin, home and login (5, 6); the Claude
editor's preparation; `restorer.precheck`; construction (10); the
`WorktreeCheckUnrun` reporting (12); `waiverNoteOf` and option checks.

## The smallest structure that agrees by construction (the agent's sketch)

Features: `commandPhases(command)`, an ordered list of phases, each naming
the facts it needs and the rules it judges, judged in turn as `phased`
already does for `check` (`command-rules-check.ts:61`). The checks made
outside the rules today become rules over new `CommandChecks` facts (the
Codex pin for editing and review, writable paths, the Codex home and
login, a HEAD with its source), each fact `Observed` or `Presumed`, a
presumed fact never refusing; the presumed set is the one explicit
exception list. Program: one interpreter walks the phases, observing each
fact and stopping at the first refusal, in place of `requireLogPhase`,
`requireUnheld`, `requireFromLog`, `editor.verified` and the separate
preparation checks. `next` calls the same judge over status's facts with
the exception set presumed, replacing `runsLogPhase`, `logPhaseRefuses`
and `withEditorRefusals`. A property test compares `next` with each
command run on fakes.
