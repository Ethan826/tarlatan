# Dogfood-39: gates that a comment or a second block cannot pass

## Task

Three gates pass when they should not, and one gate is missing from CI.
All four were found by the audit (`research/fable-audit-2026-12-11.md`)
and checked again on `v0.3.9` (`d02ae89`):

- **Inline lint configuration (audit F3).** AGENTS.md says "No
  lint-disable comments", and `eslint.rules.js` says no rule there may
  be switched off by a comment. Only the limits configuration enforces
  that (`eslint.limits.rules.js:164`,
  `linterOptions: { noInlineConfig: true }`, with its must-fail fixture
  `lint-fixtures/limits/src/no-inline-config.ts`). `buildConfig` in
  `eslint.rules.js` sets no `noInlineConfig`, so `bun run lint` (the
  layer table, the closed vocabularies, the Effect rules, the core
  syntax bans) accepts any violation that carries an `eslint-disable`
  comment. The audit's run: 57 errors on a fixture, 0 with
  `/* eslint-disable */` first.
- **Type-checker suppression comments (audit suspicion).**
  `tseslint.configs.strictTypeChecked` (`eslint.rules.js:113`) bans
  `@ts-ignore` and `@ts-nocheck` but, by default, allows
  `@ts-expect-error` with a description. `src/`, `test/`, `tools/` and
  the root configurations hold none today.
- **The findings decoder (audit suspicion).** `decodeFindingsBlock`
  (`src/format/findings.ts`) reads the last fenced `json` block of a
  reviewer's final message (`lastJsonBody`,
  `src/format/findings-block.ts`). A reply that gives its findings and
  then a second `json` block holding `[]` records a passing review.
- **Docs in CI (audit F4).** `.github/workflows/check.yml` runs
  `bun run check` and `bun run test` but not `bun run docs`, and
  `land.yml` lands `assisted` on `main` once `check` passes. A change
  that breaks the docs build lands.

After this task: no inline comment switches off a rule of the main lint
configuration; `@ts-expect-error` is refused like `@ts-ignore`; a
reviewer's final message with more than one `json` block is malformed,
whatever the blocks hold; and `check.yml` runs `bun run docs`, so
nothing lands with a broken docs build.

Read the audit's F3, F4 and its suspicions, the roadmap section "From
the Fable drafts and audit (owner, 2026-12-11)", item 2, and the code:
`eslint.config.js`, `eslint.rules.js`, `eslint.limits.rules.js`,
`lint-fixtures/` with `test/lint/fixtures.test.ts` and its manifests
(`test/lint/fixture-must-fail-*.ts`, `fixture-expectations.ts`),
`test/lint/limits.test.ts` (how the limits fixture is checked),
`src/format/findings.ts`, `src/format/findings-block.ts`,
`src/format/brief-instructions.ts` (`findingsBlockFormat`), the
decoder's callers (`src/program/review-findings.ts`,
`review-incomplete-findings.ts`, `status-incomplete-review.ts`,
`src/features/step-outcome.ts`), and both workflows.

Prior art: ESLint's `linterOptions.noInlineConfig` (flat config);
typescript-eslint's `ban-ts-comment` and its `ts-expect-error` option;
CommonMark 0.31.2, section 4.5, which the block scanner already follows.

### Input domain

A linted file has no inline configuration, or an `eslint-disable`,
`eslint-disable-next-line`, `eslint-disable-line` or `/* eslint rule:
off */` comment, in `src/` or `test/`. A file has no type-checker
comment, or `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` with or
without a description. A reviewer's final message holds zero, one, or
two or more fenced blocks whose trimmed info string is `json`, with
other fenced blocks (any other info string, or a `json` fence inside a
longer fence, which is that block's text) around them, and with or
without the `Review incomplete:` marker. Each `json` block holds a valid
list, an empty list or malformed text.

Out of scope (do not build): the limits configuration (already gated);
the skills repository's reference configuration (the coordinator asks
that repository's session after landing); `reportUnusedDisableDirectives`;
any change to `land.yml` or the docs deployment; any change to the
review outcome kinds, the log or its format.

### Rulings for this task (do not reopen)

1. **Inline configuration (owner, roadmap item 2).** `buildConfig` in
   `eslint.rules.js` sets `linterOptions: { noInlineConfig: true }` for
   every file it lints. A must-fail fixture under `lint-fixtures/src/`
   holds a violation of a house rule (one the root configuration
   reports as an error today, for example a `no-restricted-syntax` ban)
   under each of the four comment forms in the input domain, and the
   fixture test expects the rule reported on each line. A second
   fixture under `lint-fixtures/test/` does the same for a rule that
   applies to tests, so the setting covers both trees.
2. **`@ts-expect-error` (owner, 2026-12-12).** `ban-ts-comment` refuses
   `@ts-expect-error` as it refuses `@ts-ignore`, with or without a
   description, in every file `buildConfig` lints. A must-fail fixture
   holds `@ts-expect-error` with and without a description, and the
   test expects `@typescript-eslint/ban-ts-comment` on each line.
   `@ts-ignore` and `@ts-nocheck` stay refused: the fixture shows them
   too. If a fixture's comment also needs a type error to compile, the
   type error is the fixture's own and is named in its manifest entry.
3. **One `json` block (owner, 2026-12-12; supersedes plan decision P8's
   "earlier blocks are not read").** The owner's rule: a malformed or
   doubled reply suggests a confused reviewer, so the decoder is strict.
   A final message with two or more fenced blocks whose trimmed info
   string is `json` fails with `MalformedFindings`, whatever the blocks
   hold (a malformed draft followed by a valid block included), with
   the reason `the reply holds <n> json blocks; the brief asks for
   one`. One block decodes as today; none is `NoFindingsBlock` as
   today. The count follows the scanner's existing fence rules: a block
   with any other info string, or a `json` fence inside another block,
   does not count, and a block left open at the end of the message
   counts. The review is then `Unclassified` and records no findings,
   as every `MalformedFindings` does today; the final message stays in
   the published handoff file, so no reviewer text is lost.
4. **The decoder's other callers.** The incomplete review's stopgap
   (`review-incomplete-findings.ts`, dogfood-34) and `status`'s
   incomplete-review view (`status-incomplete-review.ts`) use the same
   decoder: a two-block incomplete reply keeps no findings file, and
   `status` reports it as it reports a malformed block today. No second,
   lenient decoder.
5. **The brief.** `findingsBlockFormat` says the reply ends with
   exactly one fenced block tagged json, and that a reply with more than
   one is not read. Every brief that embeds it changes with it. The
   0.3.6 baseline (`test/program/window-briefs-baseline.test.ts`, golden
   `test/fixtures/briefs/v036-window-briefs.json`) holds review briefs
   that embed the old text and is v0.3.6's own output, so it is not
   regenerated: before comparing, the test replaces the old paragraph in
   each golden review brief with the new one, exactly once, the old
   paragraph written literally in the test (not imported from `src/`)
   and the replacement asserted to have happened, so every other byte is
   still compared. The 0.3.5 golden (`v035-all-files-briefs.json`) holds
   editing briefs only; if any of them embeds the paragraph, the same
   rule applies.
6. **CI (owner, roadmap item 2).** `.github/workflows/check.yml` runs
   `bun run docs` after `bun run check` and before `bun run test`. A
   test parses `check.yml` (Bun's `Bun.YAML.parse`, available under
   `bun --bun vitest`; no new dependency) and asserts the job's `run`
   steps, in order, include `bun run check`, `bun run docs` and
   `bun run test`. No text search of the workflow.
7. **Documentation.** `src/format/README.md` and `src/domain/README.md`
   (the decoder's paragraphs), `docs/how-it-works.md` where it describes
   the findings block, AGENTS.md is not edited (its rule already says
   it), `CHANGELOG.md` under "Unreleased". A patch release: no on-disk
   format, CLI or configuration change; a reviewer's reply with two
   `json` blocks is a behavior change, stated first in the entry.
8. **Who runs what (as dogfood-38 ruling 8).** The implementer writes
   every test and runs only `bun run docs`, `bun run check` (its own git
   calls and `python3` for the prose gate are allowed) and `rg`. The
   coordinator provides and checks before dispatch `node_modules`, Bun
   1.4.5 and `python3` on `PATH`. The coordinator runs the full suite,
   the base run on `v0.3.9` and the mutations. No golden is
   regenerated (ruling 5). No live client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Each of the four disable forms, over a house rule, in `lint-fixtures/src/` and in `lint-fixtures/test/`, still reports that rule at that line. | `noInlineConfig` set only for `src/`; only the block form covered; a fixture whose rule is not an error without the comment. |
| `@ts-expect-error` with and without a description, `@ts-ignore` and `@ts-nocheck` each report `@typescript-eslint/ban-ts-comment`. | `ts-expect-error: "allow-with-description"`; a ban on `src/` only. |
| The clean controls still pass, and the repository's own `bun run lint` is clean (no file in `src/`, `test/`, `tools/` or the root configurations relied on a comment). | A rule set so wide it fails clean code. |
| Decoder: zero blocks gives `NoFindingsBlock`; one valid, one empty, one malformed block decode as today; two valid blocks, valid then `[]`, `[]` then valid, malformed then valid, and three blocks each give `MalformedFindings` naming the count; a `json` block beside a `ts` block, and a `json` fence inside a four-backtick block, decode as one block; an unclosed second `json` block counts. | A rule that refuses only when the blocks differ; a count that includes other info strings or nested fences; a scanner that drops an unclosed block. |
| Through a real caller: a review's final message with findings then `[]` is recorded `Unclassified` with no `FindingsRecorded` and no findings draft, and its handoff file holds the whole message. | A test of the decoder alone; a draft written from either block. |
| The stopgap (ruling 4): an incomplete reply with two `json` blocks writes no incomplete-findings file; with one block it writes it as today. | A lenient second decoder. |
| The brief states the one-block rule, in every brief kind that embeds `findingsBlockFormat`; the 0.3.6 baseline compares every other byte after ruling 5's one substitution, which it asserts happened. | One brief kind left with the old text; a substitution that silently matches nothing; a regenerated golden. |
| `check.yml`, parsed: the check job's steps run `check`, `docs`, `test` in that order. | A text `includes` on the file; `docs` placed after `test` or in another job. |
| Unchanged: every existing decoder, review and brief test passes, apart from the two cases ruling 3 reverses, `test/format/findings.test.ts:109` ("uses the last json block when there are two") and `:121` ("... even when an earlier one is malformed"): each now expects `MalformedFindings` naming the count, and the handoff lists both as changed assertions, not deleted ones. | Any other loosened or deleted assertion. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names (gate-integrity
   above all). Do not edit `AGENTS.md`, `CLAUDE.md` or `.claude/`.
2. Read the audit, the roadmap item and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep every file
   under 250 lines; the fixture manifests (`fixture-must-fail-*.ts`)
   are near 110: add a new manifest module rather than grow one past
   the limit.
4. Documentation (ruling 7).
5. The coordinator (ruling 8): the full suite, the base run on `v0.3.9` (`d02ae89`), and the mutations
   (`noInlineConfig` removed; set for `src/` only;
   `ts-expect-error` allowed with a description; the decoder back to
   the last block; refusing only when blocks differ; counting a `ts`
   block; ignoring an unclosed block; the stopgap given a lenient
   decoder; the `docs` step removed from `check.yml`; `docs` moved after
   `test`), each with its killing test at an assertion.

### Rules

As dogfood-38's Rules, with one exception: this task may change exactly
`eslint.rules.js` (ruling 1 and 2 only), `lint-fixtures/` and
`test/lint/` (new fixtures and their manifest entries), and
`.github/workflows/check.yml` (ruling 6 only). No other lint
configuration, check script, `package.json`, `bun.lock`, `land.yml` or
other workflow. No deleted or loosened assertion (ruling 3's one case is
changed, and listed); TSDoc on every export; no casts or lint-disable
comments outside the must-fail fixtures; no commits, no `git` but
`status` and `diff`; no `claude`, `codex` or `tl`; Bash runs only
`bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new
  behavior or regression guard, with whether it needs a base stub, and
  the stubs listed for the coordinator.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Practice for this session (owner, 2026-12-11)

Session 2 of the three-session convergence practice (roadmap, "From the
Fable drafts and audit"), with dogfood-38's guards: a finding the
coordinator tags test strength, fixture or tooling (tag and reason
recorded with `ruling add`; product when in doubt; a coverage finding
with no stated wrong implementation is product) owes no gate and is
settled by the coordinator's evidence: the check green, the finding
stated as a mutant run before the fix and killed at an assertion after
it, the whole mutant list rerun, and the base run (guards pass, new
tests fail at a named assertion, no suite collects zero tests). A
correction whose diff is confined to `test/` and `docs/` and answers
only such findings gets no Claude since-last review once that evidence
is recorded. This task's lint configuration and CI changes are tooling
under `src/`-equivalent rules: a correction touching `eslint.rules.js`
or `check.yml` is reviewed as before.
