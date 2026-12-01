# Dogfood-14: `tl next`, and qualified finding ids

## Task

Two v0.3.0 items every target asked for (roadmap "Version map";
`~/Desktop/tarlatan-feedback/waxwing.md` 2026-11-30 items 5, 6 and 8;
`pinnule.md` 2026-12-01 items 11, 13 and 14). The owner approved both
(2026-12-01) with the rulings below. The fresh task review is
[beside this file](2026-12-01-dogfood-14-task-review.md); its findings
are folded in.

Today a coordinator learns what to do next by reading `status`'s large
JSON and working out rounds by hand, and the findings draft's path is
named nowhere. Finding ids restart at `F1` in each review, so
`overrule F4` silently means the awaited review's F4
(`src/features/command-rules.ts:462-470`).

After this task, `tl next` prints a short summary of where the session
stands and which commands its rules allow now, and `overrule` accepts a
qualified id `<reviewOpId>:<findingId>`.

### Input domain

Any state directory `status` can read (including `StateMissing` and no
open session), with held restores, incomplete attempts, unusable
outcomes and back-ups. Agents and the owner read the text; scripts read
`--json`. `worktree create` is not a session command and is left out.

### Owner rulings for this task (do not reopen)

1. **Read-only.** `next` takes no lock, appends nothing, launches no
   client and creates no file or directory. It reads what `status`
   reads, through the same Program functions (the `--version` reads
   `status` makes are allowed), and never re-derives their logic: where
   a predicate is private (`keptStartOf` in `src/program/retry.ts:84`,
   `keptTargetOf` in `back-up.ts:93`, the `reportsIntact` and
   `briefsIntact` predicates of `handoff-facts.ts:98` and
   `brief-files.ts:26-31`), export it or give it an injected reader so
   `next` calls the same function.
2. **Verdicts, presumed inputs** (owner, review B1). Each verdict is
   `allowed(command, state, checks)` (`src/features/command-rules.ts:206`)
   with `checks` built as each command's own first check builds them
   (`presumedChecks`, `src/program/command-start.ts:195`): the lock held,
   `--attest` given, and the snapshot presumed passing and on the
   reviewed tree; every other field (worktree check, head, pins, holds,
   state, reports, briefs, kept refs) read as `status` reads it. The
   output says once: "judged presuming the lock, --attest and a passing
   snapshot". A launch allowed only under a quota waiver shows "allowed
   with --waive". The README lists the gates `next` does not judge: the
   verified Codex pin, the Codex home and login, admission and waivers,
   `TaskFileChanged`, attribute-source refusals in the snapshot, the
   restore pre-check, `KeptRefsRemain`, and the settle step (which can
   release a hold before a launch checks it).
3. **Which commands, with which arguments** (review I3). One line each:
   `implement`; `review`; `correct` (no `--findings`, which no rule
   reads); `reject`; `step-ended`, one line per incomplete attempt with
   its `<opId> --grant <grantId>`, or "no incomplete attempt" without
   calling `allowed`; `session close` once per `CloseKinds` value;
   `ruling add` with no `--supersedes`; `overrule` with the awaited
   review's first finding not overruled (else its first finding), or the
   literal `<findingId>` when no review is awaited; `rounds grant 1`;
   `retry`; `back-up`, under a held back-up its held target and
   `keepCount`, otherwise `open` and each of `session.backUpTargets` with
   `keepCount` false (with no session, `open` alone). The 30-line guide
   for an ordinary session excludes the per-target and per-attempt lines.
4. **What else it reports**, before the verdicts: the session (none, or
   id, tranche and state); the last attempt on the current line (role,
   op id, outcome, usable); rounds: `session.corrections` used, the limit
   from `correctionLimit` (`command-rules.ts:103`, grants included), and
   remaining; the awaited review (the review whose correction the state
   awaits, else the last review on the current line, by `lineOf`) and its
   findings, each with its qualified id, severity and whether overruled;
   the newest handoff (of the last attempt on the current line) and the
   findings draft's path, each only when the file exists.
5. **Layering and output** (owner, review I4). A `NextReport` Schema in
   Domain carries the report, refusals as their tags; a pure
   `renderNext` in Format renders the text; Program builds the report;
   the facade only chooses text or `--json` and prints. Text: one item
   per line, no colour or escape codes, stable wording. `--json`: the
   `NextReport` encoded through its Schema (refusal tags, not full
   refusal objects). `--json` is accepted only with `next`. Exit 0 when
   the report was produced, 1 under the same failures as `status`, 2 on
   a usage error. The facade README says this is the first command whose
   default output is not JSON.
6. **Qualified ids** (owner, review B3). An `overrule` argument is
   qualified when it contains `:` and the text before its first `:`
   decodes as an `OpId`; the rest is the finding id (so a reviewer's own
   id holding `:` is named `op:R2:F1`). Otherwise it is a bare id, as
   today. `Overrule` (`src/domain/session.ts:142`) and `OverruleFinding`
   gain `reviewOpId: Option<OpId>`. Within `overrulable`, only when the
   state awaits correction and before `findingRefusals`, a qualified op
   other than the awaited review's is refused with a new typed refusal
   naming both ops, and alone; in any other state `WrongState` alone, as
   today. The usage line becomes `overrule [<reviewOpId>:]<findingId>`.
7. **Qualified ids shown** (review I5, I6). `status` gains a field
   `awaitedFindings` (each with `qualifiedId`, `severity`, `overruled`),
   and `state` is unchanged. `renderFindingsDraft` takes the review's op
   (`renderFindingsDraft(reviewOpId, findings)`); both callers pass it:
   the review (`src/program/review.ts:289`) and `back-up`'s republish
   (`back-up.ts:108`, with the target review's op). The draft is what the
   owner edits into the `--findings` file, so the corrector's brief now
   shows qualified ids too; the reviewer's brief and the recorded
   `FindingsRecorded` events are unchanged.
8. **No log change**, no new event, no store version change.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| `next` with `StateMissing`, with no open session, after implement, while a correction is awaited, with corrections exhausted, with a held back-up (the held back-up allowed, others `RestoreHeld`), after an unusable attempt, and after a back-up past a later review prints the expected text (golden files); an unreadable log exits 1. | A golden that checks some lines only. |
| Each verdict equals `allowed(command, state, checks)` with the presumed checks; for `rounds grant 1` (allowed) and `overrule` outside a correction (refused), running the command then behaves as stated. | Verdicts from a second, hand-written table. |
| Rounds used, limit and remaining with zero, one and two grants and after a refunding back-up. | A limit of `maxCorrections` ignoring grants; counting every correction launched, with no refund. |
| `--json` decodes through `NextReport` and carries the text's facts; `--json` on another command is a usage error; the text holds no escape character. | A JSON shape built by hand. |
| `next` changes no byte, time or directory in the state directory (reuse `test/facade/status-read-only.test.ts`'s comparison, with an empty `PATH`) and runs while a child process holds the project lock. | — |
| `overrule <awaited review op>:F2` overrules F2; `overrule <earlier review op>:F2` is refused with the new refusal alone; bare `F2` works as before; a finding recorded as `R2:F1` is overruled as `<op>:R2:F1`; outside a correction, a qualified id gets `WrongState` alone. | A qualifier that is parsed but ignored. |
| The findings draft after a review and after a back-up past a later review carries the right review's op; `status.awaitedFindings` shows qualified ids; the reviewer brief is byte for byte unchanged. | — |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the review beside this file, and `src/facade/cli-arguments.ts`,
   `cli-commands.ts`, `cli.ts`, `main.ts`, `src/program/status.ts`,
   `production-status.ts`, `status-context.ts`, `command-start.ts`,
   `handoff-facts.ts`, `brief-files.ts`, `retry.ts`, `back-up.ts`,
   `review.ts`, `src/format/findings.ts`, `brief.ts`,
   `src/features/command-rules.ts`, `command-refusals.ts`,
   `session-line.ts`, `src/domain/findings.ts`, `session.ts`, `ids.ts`,
   and their tests, with `test/program/session-harness.ts`,
   `production-harness.ts` and `test/facade/status-read-only.test.ts`.
3. Test-first. `bun run docs` and `bun run check`.
4. Documentation: the Domain, Format, Program and facade READMEs (`next`,
   the gates it does not judge, the qualified id, the text default,
   `awaitedFindings`), CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list each existing test you changed and why. Expected:
  `test/format/findings.test.ts:184-210` and
  `test/program/assisted-cycle.test.ts:187-188` (the draft renderer's
  signature and text), `test/facade/cli-rulings.test.ts:54-55` and
  `test/features/command-rulings.test.ts:54` (the new `Option` field),
  `test/facade/cli.test.ts:159` (the usage line).
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, the text output
for two sessions, each existing test changed and why, and anything you
were unsure about.
