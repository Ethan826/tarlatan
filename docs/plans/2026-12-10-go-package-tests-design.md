# A test file passed as its package (GitHub #8)

Short design, 2026-12-10. Status: proposed; the owner picked the
approach.

## Intent

On a Go target, the implementer and the corrector cannot run a focused
test through `tl-test`. `tl-test` passes the runner exactly the files
the agent names, after checking that each is a regular file in the
worktree matching one of the command's `files` patterns
(`src/runtime/test-paths.ts`). `go test` needs a package. Observed with
Go 1.26.4 on a module whose test uses package code:

| Argument | Result |
|---|---|
| `app/adapters/a_test.go` | build fails, `undefined: Double` |
| `./app/adapters` | ok |
| `app/adapters` | fails: read as a standard-library path |
| `example.com/m/app/adapters` | ok |

ENG-440 hit both halves: the repository-relative file failed its
import-path pattern (`no-pattern-match`), and the module-prefixed path
matched but is no file (`not-regular-file`). Verification stopped, and
the focused test was run outside tarlatan. The README's advice to use
`example` for "Go's import paths" leads to the same dead end.

## Goals and non-goals

- Goal: an agent names the test file it wrote or changed, and the
  runner gets that file's package as `./<dir>`.
- Goal: every check `tl-test` makes on a file today stays as it is.
- Non-goal: choosing one test inside a package (`-run`): flags stay
  refused.
- Non-goal: module-path arguments, directory arguments, or a general
  argument template.
- Anti-goal: any new path check, or any argument reaching the runner
  that `tl-test` did not check.

## Approaches

1. **A file passed as its package (picked by the owner).** A per-command
   option; files are checked as today, then each becomes the directory
   that holds it, written `./<dir>`, once per directory. Reuses the
   checked path; the mapping is text only.
2. Directory arguments: the agent names `app/x`; a new directory check.
   Rejected: a new path check on the sandbox boundary, which would need
   adversarial review, and the agent must know the package layout.
3. An argument template such as `["./{dir}"]`. Rejected: a small
   invented language to parse, validate and document for one runner.

## Design

- Configuration: `testCommands[i].passAs`, optional, `"files"` (the
  default, today's behavior) or `"package"`. Any other value refuses the
  configuration with the entry's index, as other entry errors do.
  `example`'s check is unchanged: it is a file, and must match `files`.
- Launch file: each test command carries `passAs` as decoded, so
  `tl-test` reads it from the launch, not the configuration.
- `tl-test`: runs every existing check on the files, unchanged. Then, for
  `"package"`, a pure function in Features maps the checked files to
  arguments: each file's directory, `"."` for a file at the worktree's
  root, else `./` followed by the directory, duplicates dropped, first
  occurrence order kept. `src/program/test-run.ts` appends those
  arguments to the command instead of the files. `maxFiles` still
  counts the files the agent named.
- Brief: for a `"package"` command, the line beside the call says that
  `tl-test` runs the named file's package.
- Documentation: README's `testCommands` section (the new key, and the
  `example` sentence about Go import paths corrected), `how-it-works.md`,
  the layer READMEs, and the CHANGELOG.
- A wildcard refused (owner, 2026-12-10, task review F3): a directory
  may be named `...`, and `go help packages` reads `...` in a path as a
  wildcard, so `./app/...` would run other packages. In package mode a
  file whose directory contains `...` anywhere is refused before the
  runner starts, with a refusal reason of its own. File mode is
  unchanged.
- Launch file (owner, 2026-12-10, task review F4): the launch file is a
  state file, which the versioning rule ties to a minor release. The
  owner grants a patch exception: tarlatan writes `tl-test.json` and
  `tl-test.sh` for the release that runs the launch, and `tl-test`
  reads them within that launch, so the writer and the reader are the
  same release. The writer always writes the form, and the reader
  requires it, so a launch file without it is refused, not misread.
- Version: a patch. The log, its format, the target binding and the
  state files are unchanged; the configuration gains an optional key, as
  0.3.3 did with `reviewerCacheVariables`, so an older release refuses a
  configuration that names it. Move the clone first.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| A file's package is its directory, written `./<dir>` | `go help packages`: an import path that "begins with a . or .. element is interpreted as a file system path and denotes the package in that directory"; a list of `.go` files is "a single synthesized package made up of exactly those files" (the observed failure) | faithful |
| Directory of a path | POSIX `dirname` on the already checked relative path | faithful |
| `...` is a wildcard in a package path | `go help packages`: "An import path is a pattern if it includes one or more \"...\" wildcards" | faithful |
| Order-keeping de-duplication | Effect's `Array.dedupe` | faithful |

No adversarial review: the file check is unchanged, the mapping runs
only on files that passed it, and the one new refusal is a substring
test on text that already passed. The task review found the wildcard
case that the first version of this design missed.

## Left to the builder

The option's name in Domain's closed vocabularies, the brief's wording,
and where the mapping function sits in Features.
