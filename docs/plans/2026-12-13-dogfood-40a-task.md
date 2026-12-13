# Dogfood-40a: a findings file the log can read

## Task

The owner supervises work too large to hold in his head, and must be
able to say why every file in a slice's diff changed. One gap is the
findings file a correction is given: `correct --findings <file>` accepts
any Markdown file today, and 146 of 245 copies in the state directories
are free-form, their notes often the corrector's real instructions ("fix
R1 and R3", "do not edit docs/progress.md"), which no reader can
attribute to findings. After this task `correct` accepts only the
draft's shape (owner, 2026-12-13), and refuses any other file before
launch.

Design: `docs/plans/2026-12-13-dogfood-40-convergence-design.md`,
revision 3, section "Dogfood-40", with its owner rulings; its two
adversarial reviews are beside it in `docs/plans/2026-12-13-dogfood-40/`
(`design-review-1.md`, `design-review-2.md`; their numbers are measured
on the live logs). The owner split dogfood-40 in two (2026-12-13): 40a, the
findings file contract, lands first; 40b, `tl account`, reads what it
makes possible.

Read the design note's section "The findings file is a contract" and
review 2's B1, I4 and I7; then `src/program/correct.ts`,
`src/program/findings-file.ts` (`findingsCopyPath`, `ownerFindings`),
`src/program/correct-brief.ts`, `src/format/findings.ts`
(`renderFindingsDraft`, whose headings this contract reads back),
`src/program/review-incomplete-findings.ts` and
`src/program/stopped-review-observed.ts` and
`src/features/stopped-review-fact.ts` (the stopped review's handoff and
its reported findings), `src/program/attempt-stops.ts` (which refusals
expire a waiver), and the refusal `FindingsFileUnreadable`.

### Input domain

A findings file that is the unedited draft; the draft with findings
deleted, bodies edited, an `## Owner's notes` section added first or
last; headings naming ids the corrected review recorded, ids it did not
record, ids of another review, `coordinator:` ids, a severity other than
the recorded one; a stopped review's incomplete-findings file as the
source; two notes sections; another level-2 heading; text before
`# Findings`; no finding section; an empty file; not UTF-8 (refused
today).

Out of scope (do not build): any new event or log format change;
`tl account` (dogfood-40b); settlement, exit, budget, urgency and scope
(dogfood-41).

### Rulings for this task (do not reopen)

1. **The contract (owner, 2026-12-13; task review F3, F4).** A findings
   file is: the line `# Findings`; then one section per finding to
   answer; then at most one section headed exactly `## Owner's notes`,
   of free text, which may also come first. A finding section's heading
   line must equal, byte for byte, the heading `renderFindingsDraft`
   renders for one finding of the review being corrected: for a usable
   review, a finding its `FindingsRecorded` holds; after a stopped
   review (dogfood-34), a finding decoded from that review's handoff at
   its recorded digest (`reportedFindings`, as `stopped-review-fact.ts`
   reads it), never from the editable kept file, which is only a
   starting draft. Ids and severities are therefore never parsed, only
   compared, and a heading with a changed severity or an id of another
   review matches nothing. Each finding may appear once. A section's
   body is free (the draft renders a `File:` line and the summary,
   either of which may be edited). Every line that begins `## ` is a
   heading; `renderFindingsDraft` therefore writes a body line that
   begins with `#` (after up to three spaces) with a backslash before
   the `#`, so a summary cannot open a section. Nothing else at heading
   level 2, no text before `# Findings` but blank lines, and at least
   one finding section: a correction answers something. A finding whose
   rendered heading would span lines cannot be named; it is overruled
   or left out.
2. **The refusal and its place (task review F2, F5).** A violation
   refuses `correct` with a new refusal, `FindingsFileMalformed`, whose
   reason names the first violation in file order and its line. It is a
   refusal of the owner's file, as `FindingsFileUnreadable` is, so like
   it it expires an armed waiver (`fileDecisions` in
   `src/program/attempt-stops.ts:192`; the existing missing-file test
   keeps its behavior). Order: every refusal `correct` gives today
   before reading the file (state, the stopped review's fact, reports
   not intact, and the rest, in today's order) comes first; then
   `FindingsFileUnreadable` as today; then the shape (the heading
   rules); then membership (each heading matched to a finding). So a
   file read in the prepare step, as today, and nothing is staged or
   appended when it is refused. The parsed file is a Domain type that
   Format produces and Features judges (task review F8); place the
   modules within the import and size gates, adding modules rather than
   growing `correct.ts` (232 lines) or the refusal modules past 250.
3. **The brief.** The corrector's brief shows the findings sections and
   the owner's notes as today's brief shows the file, so a corrector
   sees what it saw before; the notes keep their heading. The copy whose
   SHA-256 `HandoffApproved` records is still the submitted bytes,
   unchanged.
4. **Documentation and release.** `src/program/README.md`,
   `src/format/README.md` and `src/features/README.md` where the
   modules are; `docs/how-it-works.md` and `docs/coordinating.md` (writing
   the findings file); CHANGELOG under "Unreleased", the refusal first,
   as a behavior change every coordinator meets. A patch release: no log
   format change. The coordinator tells every target and the skills
   repository (`tl-coordinator`, `SKILL.md:210-214`) before the release;
   the skill's update lands with it.
5. **Existing tests (task review F7).** Tests that drive `correct`
   with a free-form or heading-only findings file (among them the
   scoped review, copy-once, back-up, brief budget, brief before
   publication and the production CLI paths) would now be refused
   before their own assertions. Each gets a draft-shaped fixture, from
   one shared helper that renders the draft for the review the test
   recorded, and keeps every original assertion; the handoff lists each
   test changed, its line and why. A Format test that renders a brief
   from findings text without `correct` is unchanged.
6. **Who runs what (as dogfood-39 ruling 8; task review F1).** The
   implementer writes every test and runs only `bun run docs`,
   `bun run check` and `rg`. The coordinator provides and checks before
   dispatch `node_modules`, Bun 1.4.5 and `python3` on `PATH`, readable
   git metadata of the linked worktree, and writable `src/`, `test/`,
   `docs/`, `CHANGELOG.md` and `site/`. The coordinator runs the full
   suite, the base run on the session's base revision with the stubs the
   handoff lists (every guard passes; every new test fails at a named
   assertion), and the mutations, each kill at an assertion. No live
   client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The unedited draft passes; so do the draft with findings deleted, with edited bodies, and with `## Owner's notes` first, and last, each checked separately. | A parser that requires every recorded finding; one that rejects edited bodies; notes accepted only in one position. |
| Each violation refuses with `FindingsFileMalformed`, naming the first violation and its exact line, through `correct`: an unknown id, `coordinator:C1`, a heading whose severity differs from the recorded one, the id of an earlier real review that reuses the same local id (`F1`), a finding section twice, two notes sections, another level-2 heading, text before `# Findings`, no finding section, an empty file; and a file with a shape violation after a membership one names the earlier line. | A refusal that names no line or the wrong one; one that launches anyway; a parse of ids that accepts another review's `F1`. |
| A summary holding a line `## X (major)` renders escaped in the draft, and the draft passes unedited. | A summary that opens a section. |
| After a stopped review, a finding reported in its handoff passes; an id invented in the kept file, and a severity changed there, are refused even when that edited kept file is the one passed. | The kept file trusted as its own authority. |
| Order: a state refusal, and reports not intact, win over a malformed file; a missing file still gives `FindingsFileUnreadable`; nothing is staged or appended on any of them. | A malformed-file refusal that hides a state refusal; a check after the log phase. |
| The refusal expires an armed waiver, as `FindingsFileUnreadable` does. | A waiver left armed by one and expired by the other. |
| The corrector's brief shows the sections and notes as before, and `HandoffApproved`'s digest is the submitted bytes'. | Notes dropped from the brief; a digest of a rewritten file. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`.
2. Read the design note, its two reviews and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep every file
   under 250 lines.
4. Documentation (ruling 4).
5. The coordinator (ruling 6), with mutations: a heading matched by id
   alone (severity ignored); ids matched across reviews; a duplicate
   finding section accepted; a second notes section accepted; the kept
   file used as the stopped review's authority; the body escape
   dropped; the malformed check after a state refusal's place; the
   waiver kept armed; notes dropped from the brief.

### Rules

As dogfood-39's Rules: no change to lint configuration, check scripts,
`package.json`, `bun.lock` or CI; no deleted or loosened assertion; TSDoc
on every export; no casts or lint-disable comments; no commits, no `git`
but `status` and `diff`; no `claude`, `codex` or `tl`; Bash runs only
`bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new
  behavior or regression guard, with any base stub listed.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Practice for this session (owner, 2026-12-11)

Session 3 of the three-session convergence practice, with dogfood-38's
guards, as dogfood-39's task states them.

### Task review (2026-12-13)

Task review `mxm8jaev-dwmcm` (Codex, worktree at `caba378`) found seven
major and one minor finding, each checked against the tree. The
coordinator answers them; these answers are rulings of this task.

- F1: the design reviews are now beside the task, inside the worktree;
  ruling 6 restores dogfood-39's preflight and fixes the base run and
  its evidence.
- F2: confirmed (`attempt-stops.ts:194`, `FindingsFileUnreadable` is a
  refusal and expires a waiver); ruling 2 gives the new refusal the same
  behavior and says so.
- F3: ruling 1 compares heading lines with the rendered heading instead
  of parsing ids and severities, and escapes `#` at the start of a body
  line, so no grammar for free text is needed.
- F4: ruling 1 takes a stopped review's findings from its handoff at the
  recorded digest, never from the editable kept file.
- F5: ruling 2 orders the refusals.
- F6: the Tests rows now hold each control the review named.
- F7: ruling 5 covers the existing tests and their fixtures.
- F8: ruling 2 places the parsed file in Domain and keeps modules within
  the gates.

### Session record (mxma5chw-374zkf, 2026-12-13)

Closed `finished` with the owner's OK after the Codex re-gate, whose one
minor finding the owner overruled and carried. Session 3 of the
convergence practice.

| Step | Client | Result |
|---|---|---|
| implement (`mxma5hpu-e44s3y`) | Claude, Opus 5.5 | Success ($14.18); 39 paths in scope; 13 existing tests converted to draft fixtures |
| check 1 | | green, 6931 passed |
| review 1 (`mxmbfwzw-mloe22`) | Codex, whole | 3 major, 1 minor; correction 1 ($1.01) |
| check 2 | | green, 6937 passed |
| review 2 | Claude, since-last | no findings |
| gate (`mxmc2wsl-utz8dk`) | Codex, whole | 1 major, 3 minor (F3 fixed by the owner's choice); correction 2 ($2.01) |
| check 3 | | 8 timing failures under load, none in the slice's files; the six files pass alone |
| coordinator verification | | base run and 14 mutants; m12, m15 to m17 rerun after correction 2 |
| review 3 (`mxmdg6wx-a3yyps`) | Claude, since-last | 1 minor, the third carriage-return instance; standing grant; correction 3 swept the class ($0.80) |
| check 4 | | green, 6952 passed; m18 killed |
| review 4 | Claude, since-last | no findings |
| re-gate (`mxme2dxj-xn705q`) | Codex, whole | 1 minor (diagnostic line only), overruled and carried (owner) |

Review 1: a notes section between findings passed (F1); a heading two
recorded findings render alike passed (F2); the base stubs missed a
constructor change (F3, tooling); a cross-review case changed two things
at once (F4, test strength). The gate: a carriage return inside a body
passed (F1, major); the first violation in file order (F2); a lone
surrogate written as U+FFFD let the unedited draft miss its own finding,
or another finding claim the heading (F3); test labels (F4, tooling).
Carriage returns came back three times (review 1's interpretation, the
gate's F1, review 3's lone CR mid-line), so correction 3 refused any CR
anywhere in the file instead of fixing the instance.

Base run on `v0.3.10` with the handoffs' stubs: it type-checks; the 13
converted tests keep every assertion; 30 new tests fail at assertions.
Mutations: 13 of 14 killed at assertions before correction 2, the
survivor being the gate's F1; after the corrections, m12 and the new
m15 to m18 all killed at assertions. Report:
`~/Desktop/tarlatan-runs/dogfood-40a/base-and-mutations.md`. Notes, not
findings: the refusals through `correct` share one test case, and m06,
m07 and m10 each have one killing test.

Carried (owner): the re-gate's F1, a whitespace-only file whose carriage
return follows line 1 is refused as blank at line 1, not at the CR's line.
