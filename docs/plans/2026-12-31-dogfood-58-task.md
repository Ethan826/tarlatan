# dogfood-58: upgrade Effect, type-check with TypeScript 7, and refuse old evidence

Status: draft, 2026-12-31. The Codex task review has not run, and the owner
has not approved the session.

This is Q19 in `docs/backlog.md`. The owner added the third part on
2026-12-31, after a second reader of dogfood-57 found evidence that was
older than the final tree.

## The problem

- Effect 4.2.1, which tarlatan pins, can run one item of a concurrent
  `Effect.forEach` twice when the limit is lower than the number of items.
  On 2026-12-31 the coordinator ran the durable-effect project's script
  against three versions. The script showed the fault on 4.2.1, and not on
  4.2.2 or 4.2.3. No code in `src/` sets such a limit today.
- The type check takes about 10 seconds with TypeScript 6.0.3 and about 2
  with 7.1.2, one run each on the coordinator's Mac. ESLint and TypeDoc need
  version 6 as a library, so both versions must be installed.
- Effect's issue 12620: the type checker can miss an unhandled error in a
  call of `Effect.catchTag`, `catchTags`, `catchIf`, or `catchFilter`. It
  does so when the effect is the first argument and the result has a
  declared type. The coordinator reproduced it on 4.2.1 and on 4.2.3. Three
  calls in `src/` have that form. In a scratch copy the coordinator changed
  them to `effect.pipe(Effect.catchTag(...))`, and the type check found no
  hidden error.
- In dogfood-57 the coordinator recorded a failed GitHub check as passed, and
  closed the session with mutant runs from before the last correction. A
  second reader found the old runs, and a rerun gave the same results. The
  script that now records a check, `~/Desktop/tarlatan-runs/record-check.sh`,
  is outside the repository, has no tests, and has one worktree's path in it.

## What the coordinator tried

In a scratch copy of `441ae98` the coordinator installed `effect` and
`@effect/vitest` 4.2.3, and TypeScript 7.1.2 beside 6.0.3.

- The lockfile changed only in those packages and the platform packages of
  TypeScript 7. None of them declares an install script.
- The `@stability` and `@since` tags in `effect/workflow` and
  `effect/cluster` did not change, and neither did the set of modules.
- Both compilers reported no errors, and version 7 reported an error that
  the coordinator planted.
- GitHub ran the full checks on that tree, `a099ec6f`, and all eight jobs
  passed (run 53055361364).

## Input domain

- The upgrade: the pins in `package.json`, and the APIs of Effect that
  `src/` and `test/` use. No other package changes its version.
- The evidence script: a file that the coordinator writes for one session,
  and the output files of `ci-check.sh` and `ci_mutants.py`. The script
  refuses any file that does not have the expected form.

## Rulings

The owner made rulings 1 and 6. The coordinator made the others on
2026-12-31. The task reviewer may question the coordinator's rulings. The
implementer treats all the rulings, the owner's and the coordinator's, as
final.

1. (Owner, 2026-12-29.) `bun run check` type-checks with TypeScript 7.
   TypeScript 6 stays installed for the tools that load the compiler as a
   library.
2. The coordinator changes `package.json`, `bun.lock`, and the
   `effectVersion` in `docs/stability-watch.json` after the implementation,
   and logs that change with `tl change` before the first review. The
   implementer has no network and cannot install packages. Until then the
   worktree has Effect 4.2.1 and TypeScript 6. All code and tests of the
   implementer must pass on both sets of versions.
3. TypeScript 7 is installed as `@typescript/native`, an alias of
   `npm:typescript@7.1.2`. The script `check` starts its compiler by path,
   `node_modules/@typescript/native/bin/tsc`. Both packages have a command
   named `tsc`, and only one of them can be in `node_modules/.bin`. Snoot
   instead installs ESLint and TypeScript 6 in a folder of their own. That
   arrangement does not fit here. Seven test files import `typescript` from
   the root, and so do TypeDoc and the vendored lint rules.
4. Effect goes to 4.2.3 and not to 4.2.2. 4.2.3 came out on 2026-12-30, one
   day before this task. The notes of 4.2.3 list a fix to `Effect.catchTag`,
   which `src/` uses. The full checks on the trial tree are the evidence
   that the newer version works here.
5. Change the three calls named under "The problem" to the form with
   `pipe`: two in `src/program/worktree-reading.ts` and one in
   `src/program/check-export.ts`. Behavior stays the same. Leave the other
   calls, whose results have no declared type. Do not add a lint rule: the
   Effect issue is open, and a fix there would remove the need.
6. (Owner, 2026-12-31.) One script records a hosted check and refuses the
   gate review when evidence is old. Its form is ruling 7.
7. The script is `tools/coordinator/evidence.py`, in Python like its
   neighbors:

   ```
   evidence.py record --tl <tl> <evidence.json>
   evidence.py review --tl <tl> <evidence.json>
   ```

   `<tl>` is the path of the target's wrapper. The script asks `<tl> status`
   for the supervisor worktree's path and the session's current tree. It
   computes the tree of the files now in the worktree with a temporary
   index, and refuses when the two trees differ.

   `<evidence.json>` is a JSON object with exactly two keys. `check` is the
   path of an output of `ci-check.sh`. `required` is a list, which may be
   empty, of objects with exactly these keys:

   - `name`, a string of at least one character, unique in the list;
   - `output`, the path of a file with exactly one line that starts with
     `tree <40 lowercase hexadecimal digits>`, followed by a space or the
     end of the line;
   - `lines`, a list with at least one line, each of which must be in the
     file exactly once;
   - `paths`, a list of paths in the repository. When it is empty, the
     evidence must be about the current tree itself. Otherwise the
     evidence's tree and the current tree must have the same content under
     every listed path, and each path must exist in the current tree.

   `record` refuses unless the output that `check` names has exactly one
   `tree` line with the current tree and exactly one line that starts with
   `RESULT`, which reads `RESULT completed success`. It then runs `<tl>
   check waive --note <note>`. The script writes the note itself, from the
   tree and the run's URL, so that the coordinator cannot type a result that
   the file does not show. `record` launches nothing else.

   `review` first asks `<tl> next --json` whether the gate review is owed.
   If it is, `review` checks every entry of `required`. When an entry fails,
   `review` refuses, and its message lists each entry that failed. Otherwise
   `review` runs `<tl> review --waive --attest` and exits with the status of
   that command. If the gate review is not owed, `review` runs the same
   command without reading `required`. It never records a check: `tl` itself
   refuses a review without one (`CheckRequired`).

   When the script refuses, it writes the reason to stderr and exits 1, before
   it runs any command of `<tl>` that writes to the log.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | `record` runs `check waive` once, with the tree and the URL in the note, when the output reports success for the current tree | a script that refuses everything; a note taken from an argument |
| 2 | `record` refuses, and runs no command that writes, for each of these: `RESULT completed failure`; no `RESULT` line; two `RESULT` lines; the output of another tree; two `tree` lines; a missing file | a script that looks for the word `success` anywhere in the file |
| 3 | both commands refuse when the worktree differs from the session's current tree, also when only an untracked file was added, and leave the worktree's own index unchanged | a comparison of tracked files only; `git add` in the real index |
| 4 | when the gate review is owed, `review` refuses for evidence of another tree with an empty `paths`, and for evidence whose tree differs under a listed path. The message lists all the entries that fail. `review` launches when the trees differ only outside the listed paths | only the first entry checked; `paths` ignored |
| 5 | `review` refuses when a line of `lines` is missing or is in the file twice, and when a listed path is not in the current tree | a misspelled path that has no difference and passes |
| 6 | when the gate review is not owed, `review` launches although the evidence is old | evidence required for each review |
| 7 | the script refuses a file with a wrong or missing key, a repeated or empty name, an empty `lines`, and text that is not JSON | an invalid entry skipped with no error |
| 8 | `review` exits with the status of `<tl> review` | a failed launch reported as success |
| 9 | (the coordinator's) `bun run check` runs TypeScript 7: with a type error planted in `src/`, it fails, and the error comes from version 7 | the name `tsc` resolved to version 6 |

The tests of facts 1 to 8 are Vitest files under `test/tools/`. They use the
stand-ins that are there since dogfood-57, with a new one for `tl`. The tests
of facts 3 to 5 use real git in a temporary repository. The coordinator
shows fact 9 in a scratch copy and puts the output in the session record.

## Documents

- `docs/dependency-intake.md`: an upgrade review for `effect` and
  `@effect/vitest`, and an entry for `@typescript/native`. The coordinator
  writes both with the change of ruling 2, from the release notes.
- `tools/coordinator/README.md`: a section on `evidence.py`, in the form of
  the sections on the other scripts. It states these limits: the script
  cannot tell whether `required` lists all the evidence, or whether the
  `paths` of an entry are wide enough, and nothing forces the coordinator to
  use the script.
- `docs/coordinating.md`: where it tells the coordinator to record a
  hosted check for tarlatan, name `evidence.py record`. In "Evidence and
  later edits", name `evidence.py review`.
- `CHANGELOG.md`, under "Unreleased": the new versions, since tarlatan runs
  on Effect.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test.
- House style (`AGENTS.md`): decision-core-architecture,
  readable-functional-code, and effect-v4, the module and declaration
  limits, 80 columns, TSDoc on exports, no lint-disable comments.
- Run every shell command from the worktree root. Run the test files you
  change through `tl-test`, and give its result lines in the handoff.
- You cannot delete files. Do not create a scratch file in the repository.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, `docs/backlog.md`,
  `docs/stability-watch.json`, `docs/dependency-intake.md`, the scripts that
  are already in `tools/coordinator/`, or anything under `.claude/`,
  `.github/`, or `tools/prose/`.
- If the sandbox refuses a check, say so in the handoff and finish the rest.
  The coordinator runs that check. Do not write `Work incomplete:` only
  because the sandbox refused a check.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files pass
  through `tl-test`. No test is red at the handoff.
- GitHub runs the full checks on the exact tree after the coordinator has
  changed the packages (ruling 2), and again after each correction.
- Before each gate review, `ci_mutants.py` runs on GitHub from the current
  tree with at least one fault for each of facts 2 to 6. The report must
  say `KILLED` for every fault.
- The handoff lists every file changed and why, and says which test shows
  each fact.

## Scope

Not in this slice: `tl check` on GitHub runners (Q9), which replaces
`record`; a move to TypeScript 7 alone; newer versions of the other
packages; and the vendored copies of the skills.

No row of `2026-11-23-prior-art-lessons.md` applies to the upgrade. One row
is the model for ruling 7: in agentd, an approval of a tree is void once the
tree changes. Here the same holds for evidence about a tree.
