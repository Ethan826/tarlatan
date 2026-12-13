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
   every file it lints. Must-fail fixtures under `lint-fixtures/src/`
   hold a violation of a house rule (one the root configuration reports
   as an error today, for example a `no-restricted-syntax` ban) under
   each of the four comment forms in the input domain, one form per
   fixture file, so a file-wide directive cannot mask another form
   (task review F4); the fixture test expects the rule reported, at
   error severity, on each line. The same set under
   `lint-fixtures/test/` covers a rule that applies to tests. With
   `noInlineConfig`, ESLint also reports each ignored directive as a
   warning with a null rule id, which `parseErrorsIn`
   (`test/lint/fixtures.test.ts:93`) now counts as a parse error (task
   review F3). The runner may change only so that a fixture's manifest
   entry can expect that warning on its designated line, as
   `test/lint/limits.test.ts:62` already expects it for the limits
   fixture; any other null-rule message still fails as a parse error.
2. **`@ts-expect-error` (owner, 2026-12-12).** `ban-ts-comment` refuses
   `@ts-expect-error` as it refuses `@ts-ignore`, with or without a
   description, in every file `buildConfig` lints. Must-fail fixtures in
   both `lint-fixtures/src/` and `lint-fixtures/test/` hold
   `@ts-expect-error` with no description and with a description of at
   least 10 characters (so a description-only allowance fails, task
   review F4), and the test expects `@typescript-eslint/ban-ts-comment`
   on each line. `@ts-ignore` and `@ts-nocheck` stay refused, each in
   its own fixture, so each ban is checked alone, at the base too. If a fixture's comment also needs a type error to compile, the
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
   the published handoff file, so no reviewer text is lost. The doc
   comment on `NoFindingsBlock` (`src/domain/findings.ts:39`) and the
   decoder's TSDoc state the new rule (task review F5).
4. **The decoder's other callers.** The incomplete review's stopgap
   (`review-incomplete-findings.ts`, dogfood-34) and `status`'s
   incomplete-review view (`status-incomplete-review.ts`) use the same
   decoder: a two-block incomplete reply keeps no findings file, and
   `status` reports it as it reports a malformed block today. So does
   the task review (`src/program/task-review.ts`, its own record and
   draft path): a doubled reply records no findings and writes no
   draft, and its handoff holds the whole message. No second, lenient
   decoder (task review F6).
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
   rule applies. The substitution applies only when the test compares
   against the stored golden, never in its `TL_WINDOW_GOLDEN_OUT`
   generation mode, whose self-comparison stays as it is. The
   independent expected texts in `test/format/brief-review.test.ts:146`
   and `test/format/review-tmpdir-briefs.test.ts:197`, `:210` and `:226`
   change only in the ruled wording; their equality assertions stay
   (task review F7).
6. **CI (owner, roadmap item 2).** `.github/workflows/check.yml` runs
   `bun run docs` after `bun run check` and before `bun run test`. A
   test parses `check.yml` (Bun's `Bun.YAML.parse`, available under
   `bun --bun vitest`; no new dependency) and asserts the job's `run`
   steps, in order, include `bun run check`, `bun run docs` and
   `bun run test`, and that the docs step has no `if` and no
   `continue-on-error` (nor has the job), since `land.yml` trusts the
   job's success (task review F8). No text search of the workflow.
   `Bun.YAML.parse` gets a test-only ambient declaration returning
   `unknown`, its result decoded with Schema; `test/program/bun-heap.d.ts`
   declares only `Bun.gc` today, so extend that declaration or give the
   new member its own merged interface, never `any`.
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
   1.4.5 and `python3` on `PATH`, readable git metadata of the linked
   worktree, and writable `src/`, `test/`, `docs/`, `lint-fixtures/`,
   `eslint.rules.js`, `.github/workflows/check.yml`, `CHANGELOG.md` and
   `site/` (task review F1). The coordinator runs the full suite,
   the base run on `v0.3.9` and the mutations. No golden is
   regenerated (ruling 5). No live client run.
9. **The skills repository (owner, 2026-12-12; task review F2).**
   AGENTS.md asks that a rule like these two be lifted into its owning
   skill in the same piece of work. The owner's skills repository lifts
   both (`noInlineConfig` in the reference configuration's
   `buildConfig`, and `ban-ts-comment` refusing `@ts-expect-error`),
   each with its own must-fail check, in parallel, through that
   repository's own session. Dogfood-39 does not close until that
   change has landed there; the implementer does not touch it.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Each of the four disable forms, each in its own file, over a house rule, in `lint-fixtures/src/` and in `lint-fixtures/test/`, still reports that rule at error severity at that line, and the ignored directive's null-rule warning is expected on its line only. At the base (`v0.3.9`) each directive suppresses its target, which the base run shows. | `noInlineConfig` set only for `src/`; only the block form covered; one file whose file-wide directive masks the others; a fixture whose rule is not an error without the comment; a runner that ignores every null-rule message. |
| `@ts-expect-error` with no description and with a description of at least 10 characters, in both trees, and `@ts-ignore` and `@ts-nocheck` each in their own fixture, report `@typescript-eslint/ban-ts-comment`. | `ts-expect-error: "allow-with-description"`; a ban on `src/` only. |
| The clean controls still pass, and the repository's own `bun run lint` is clean (no file in `src/`, `test/`, `tools/` or the root configurations relied on a comment). | A rule set so wide it fails clean code. |
| Decoder: zero blocks gives `NoFindingsBlock`; one valid, one empty, one malformed block decode as today; a whitespace-padded `json` info string counts; two identical valid bodies, two different valid blocks, valid then `[]`, `[]` then valid, malformed then valid, and three blocks each give `MalformedFindings` with the exact reason for two and for three; a `json` block beside a `ts` block, and a `json` fence inside a four-backtick block, decode as one block; an unclosed second `json` block counts. | A rule that refuses only when the blocks differ (killed by the identical bodies); a count that includes other info strings or nested fences; a scanner that drops an unclosed block. |
| Through a real caller: a review's final message with findings then `[]` is recorded `Unclassified` with no `FindingsRecorded` and no findings draft, and its handoff file holds the whole message; a task review whose reply is doubled records no findings and no draft, with its full handoff. | A test of the decoder alone; a draft written from either block; the task review left on the old decoder. |
| The stopgap (ruling 4): an incomplete reply with two `json` blocks, the last one nonempty (so the old decoder would write a file), writes no incomplete-findings file, `status` shows no `incompleteReview` for it, and `correct` after it is refused `NoFindingsToCorrect`; with one block each behaves as today. | A lenient second decoder; a fixture whose last block is empty, which the old decoder also skips. |
| The brief states the one-block rule, in every brief kind that embeds `findingsBlockFormat`; the 0.3.6 baseline compares every other byte after ruling 5's one substitution, which it asserts happened. | One brief kind left with the old text; a substitution that silently matches nothing; a regenerated golden. |
| `check.yml`, parsed: the check job's steps run `check`, `docs`, `test` in that order, and neither the docs step nor the job has an `if` or `continue-on-error`. | A text `includes` on the file; `docs` placed after `test` or in another job; a docs step with `if: false` or `continue-on-error: true`. |
| Unchanged: every existing decoder, review and brief test passes, apart from the two cases ruling 3 reverses, `test/format/findings.test.ts:109` ("uses the last json block when there are two") and `:121` ("... even when an earlier one is malformed"): each now expects `MalformedFindings` naming the count, and the handoff lists both as changed assertions, not deleted ones. | Any other loosened or deleted assertion. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. The
   gate-integrity skill is not vendored here (task review F1); what
   this task needs of it is in the rulings: every new rule has a
   must-fail fixture that fails at the base for the stated reason, the
   clean controls still pass, and no exemption is added. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`.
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
   `test`; `continue-on-error` on the docs step; the fixture runner
   ignoring every null-rule message), each with its killing test at an
   assertion.

### Rules

As dogfood-38's Rules, with one exception: this task may change exactly
`eslint.rules.js` (ruling 1 and 2 only), `lint-fixtures/` and
`test/lint/` (new fixtures, their manifest entries, and ruling 1's
runner change), and
`.github/workflows/check.yml` (ruling 6 only). No other lint
configuration, check script, `package.json`, `bun.lock`, `land.yml` or
other workflow. No deleted or loosened assertion (ruling 3's two
reversed cases are changed, and listed); TSDoc on every export; no casts or lint-disable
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

### Task review (2026-12-12)

Task review `mxkqjsbe-97qjyz` (Codex, worktree at `585569e`) found six
major and two minor findings, each checked against the tree. The owner
ruled F2 (ruling 9: the skills repository lifts both rules in parallel,
and dogfood-39 waits for it); the coordinator answers the rest. These
answers are rulings of this task.

- F1: ruling 8's preflight restored, with every path this task writes;
  step 1 states what the task needs of gate-integrity, which is not
  vendored.
- F3: ruling 1 allows the fixture runner to expect the ignored
  directive's null-rule warning, confirmed by
  `test/lint/limits.test.ts:62`, and nothing wider.
- F4: rulings 1 and 2 put each directive form and each suppression
  comment in its own fixture, with a described `@ts-expect-error` in
  both trees.
- F5: the decoder row adds identical bodies, a padded info string and
  the exact reasons; ruling 3 updates the `NoFindingsBlock` comment.
- F6: ruling 4 and the stopgap row cover the task review, `status` and
  `NoFindingsToCorrect`, with a nonempty last block.
- F7: ruling 5 names the independent expected texts and limits the
  golden substitution to the comparison mode; the Rules count two
  reversed cases.
- F8: ruling 6 and its row refuse a skippable docs step and type
  `Bun.YAML.parse` for tests only.

### Session record (mxkqyvqy-1ty5u8, 2026-12-12 to 2026-12-13)

Closed `finished` with the owner's OK and without a further gate, after
the skills repository landed the lint lift (ruling 9: `f3ba4f0`, released
as v2.0.0 at `15640e2`). Session 2 of the convergence practice.

| Step | Client | Result |
|---|---|---|
| implement (`mxkqz61b-7j95b8`) | Claude, Opus 5.5 | Success ($8.49); 43 paths, all in the task's permitted set |
| check 1 | | green, 6867 passed |
| review 1 (`mxkrxfls-eur4wz`) | Codex, whole | 1 major, 1 minor; correction 1 ($1.68) |
| coordinator change (`mxksgu4z-qlh60i`) | | deleted three placeholders correction 1 could not delete |
| check 2 | | green, 6872 passed |
| review 2 | Claude, since-last | no findings |
| gate (`mxksspmz-7gh8p1`) | Codex, whole | 2 minor: F1 to correction 2 ($0.37, `test/lint/` only); F2 overruled and carried (owner, R5) |
| check 3 | | green, 6876 passed |
| review 3 | Claude, since-last | no findings |
| coordinator verification | | base run and 24 mutants (R8) |

Review 1: F1 (major, product, in scope) the comment protections covered
`.ts` files only, while `bun run lint` also lints `.js`, the root
configurations among them; F2 (minor, test strength) the fixture runner
excused a null-rule message by its line alone. The gate's F1 was a
second instance of that cause (matching the warning by substring), fixed
by exact equality and settled by evidence (R6, R7): the substring mutant
killed at two assertions after the fix, check 3 green. `tl` still
required a Claude review before the finding counted as closed, and close
still said `GateReviewOwed`; dogfood-41 takes both.

Base run on `v0.3.9` with the slice's 33 test and fixture paths, no
stubs: 189 tests, 162 pass, 27 fail, each at an assertion; at the base
each disable directive suppresses its target and the check job has no
docs step. Mutations: 23 of 24 killed at assertions. Report:
`~/Desktop/tarlatan-runs/dogfood-39/base-and-mutations.md`.

Carried (owner): the gate's F2 (R5), the json-block scanner copying the
growing list of bodies at each closing fence, quadratic in block count,
without practical cost; the survivor m16b (the 0.3.6 golden's
substitution applied in generation mode is not covered) and the
generator command missing `window-briefs-one-block.ts`, both to roadmap
item 5 (R9).
