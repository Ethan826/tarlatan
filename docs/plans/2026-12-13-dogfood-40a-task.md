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
adversarial reviews are in `~/Desktop/tarlatan-runs/dogfood-40/` (the
coordinator supplies them with `--include`; their numbers are measured on
the live logs). The owner split dogfood-40 in two (2026-12-13): 40a, the
findings file contract, lands first; 40b, `tl account`, reads what it
makes possible.

Read the design note's section "The findings file is a contract" and
review 2's B1, I4 and I7; then `src/program/correct.ts`,
`src/program/findings-file.ts` (`findingsCopyPath`, `ownerFindings`),
`src/program/correct-brief.ts`, `src/format/findings.ts`
(`renderFindingsDraft`, whose headings this contract reads back),
`src/program/review-incomplete-findings.ts` and
`src/program/stopped-review-observed.ts` (the stopped review's kept
file), and the refusal `FindingsFileUnreadable`.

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

1. **The contract (owner, 2026-12-13).** A findings file is: the line
   `# Findings`; then one `## <reviewOpId>:<findingId> (<severity>)`
   section per finding to answer, its body free (the draft renders a
   `File:` line and the summary, either of which may be edited); then at
   most one `## Owner's notes` section of free text, which may also come
   first. Nothing else at heading level 2, and no text before
   `# Findings` but blank lines. Each heading's qualified id must be a
   finding that the review being corrected recorded
   (`FindingsRecorded`), or, after a stopped review (dogfood-34), one
   its kept incomplete-findings file holds; the severity in the heading
   is the recorded one. A file with no finding section is refused too:
   a correction answers something. Every violation refuses `correct`
   before the log phase with a new refusal, `FindingsFileMalformed`,
   whose reason names the first violation and its line; an armed waiver
   stays armed (as `FindingsFileUnreadable` does). The rules are judged
   in Features from the parsed file and the session state; the parse is
   Format's, the strict inverse of `renderFindingsDraft`.
2. **The brief.** The corrector's brief shows the findings sections and
   the owner's notes as today's brief shows the file, so a corrector
   sees what it saw before; the notes keep their heading.
3. **Documentation and release.** `src/program/README.md`,
   `src/format/README.md` and `src/features/README.md` where the
   modules are; `docs/how-it-works.md` and `docs/coordinating.md` (writing
   the findings file); CHANGELOG under "Unreleased", the refusal first,
   as a behavior change every coordinator meets. A patch release: no log
   format change. The coordinator tells every target and the skills
   repository (`tl-coordinator`, `SKILL.md:210-214`) before the release;
   the skill's update lands with it.
4. **Who runs what (as dogfood-39 ruling 8).** The implementer writes
   every test and runs only `bun run docs`, `bun run check` and `rg`. The
   coordinator runs the full suite, the base run on the release before
   this one, and the mutations. No live client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| the unedited draft, the draft with findings deleted, with edited bodies, with `## Owner's notes` first or last, each pass. | A parser that requires every recorded finding; one that rejects edited bodies. |
| each violation refuses with `FindingsFileMalformed` naming it and its line: an unknown id, another review's id, `coordinator:C1`, a severity other than the recorded one, two notes sections, another level-2 heading, text before `# Findings`, no finding section, an empty file. | A refusal that names no line; one that launches anyway; a lenient parse that skips unknown headings. |
| after a stopped review, ids from its incomplete-findings file pass; ids not in it are refused. | The stopped-review case refused (no `FindingsRecorded`). |
| the refusal keeps an armed waiver and appends nothing. | A waiver consumed by a refused correction. |
| the corrector's brief shows the sections and notes as before. | Notes dropped from the brief. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`.
2. Read the design note, review 2 and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep every file
   under 250 lines.
4. Documentation (ruling 3).
5. The coordinator (ruling 4), with mutations: the parser accepting an
   unknown id, another review's id or a wrong severity; a second notes
   section accepted; the stopped-review source ignored; the waiver
   consumed; notes dropped from the brief.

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
