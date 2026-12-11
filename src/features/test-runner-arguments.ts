// The arguments `tl-test` appends to a command, from the files that
// passed every existing check (dogfood-36 rulings 4 and 5a; design
// 2026-12-10-go-package-tests-design.md). The files form passes them as
// named. The package form passes each file's package, its directory
// written as `go help packages` reads a file system path: `./<dir>`, or
// `.` at the worktree's root, once per directory, first seen first. Pure,
// text only: the directory is POSIX `dirname` of the checked relative
// path, computed with string operations, since Features may not import
// `node:path`. In the package form a directory holding `...`, which
// `go help packages` reads as a wildcard, is refused.
import { Array as Arr, Match, Option, Result, String, pipe } from "effect"
import { constant } from "effect/Function"
import {
  TestArgumentForms,
  TestRefusalReasons,
  TestRefused,
  type TestArgumentForm,
  type TestRun,
} from "../domain/test-runs.ts"

/** The separator of a plain relative path's components. */
const separator = "/"

/** The package argument of a file at the worktree's root. */
const rootPackage = "."

/** What starts a package argument below the root: a file system path. */
const relativeMark = "./"

/**
 * What makes a package path a pattern: "An import path is a pattern if it
 * includes one or more \"...\" wildcards" (`go help packages`).
 */
const packageWildcard = "..."

/**
 * The runner's arguments for checked files in `form` (ruling 4): the files
 * unchanged for the files form; for the package form, each file's
 * {@link packageOf}, duplicates dropped with the first kept
 * (`Array.dedupe`). Total; an empty list gives an empty list.
 */
export const runnerArguments = (
  form: TestArgumentForm,
  files: ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Match.value(form).pipe(
    Match.when(TestArgumentForms.Files, constant(files)),
    Match.when(TestArgumentForms.Package, () => packageArguments(files)),
    Match.exhaustive,
  )

/**
 * The runner's arguments for a run whose files passed every existing
 * check (rulings 4 and 5a), or, in the package form, `package-pattern`
 * naming the first file whose directory holds `...`. The files form is
 * never refused here.
 */
export const checkedRunnerArguments = (
  run: TestRun,
): Result.Result<ReadonlyArray<string>, TestRefused> =>
  Option.match(wildcardFile(run.spec.passAs, run.files), {
    onNone: () => Result.succeed(runnerArguments(run.spec.passAs, run.files)),
    onSome: (file) =>
      Result.fail(
        new TestRefused({
          reason: TestRefusalReasons.PackagePattern,
          argument: file,
        }),
      ),
  })

/**
 * The package argument of one checked file: its directory as `./<dir>`,
 * or `.` when it lies at the root. The path is plain (no empty, `.` or
 * `..` component), so dropping its last component is POSIX `dirname`.
 */
export const packageOf = (file: string): string =>
  directoryArgument(directoryOf(file))

/** Each file's package, once per directory, first seen first. */
const packageArguments = (
  files: ReadonlyArray<string>,
): ReadonlyArray<string> => Arr.dedupe(Arr.map(files, packageOf))

/** A directory as a package argument: `.` for the root, else `./<dir>`. */
const directoryArgument = (directory: string): string =>
  String.isEmpty(directory) ? rootPackage : `${relativeMark}${directory}`

/** The directory of a plain relative path; empty at the root. */
const directoryOf = (file: string): string =>
  Arr.join(Arr.dropRight(String.split(file, separator), 1), separator)

/**
 * The first file whose directory holds `...`, in the package form only;
 * none in the files form, which is unchanged (ruling 5a).
 */
const wildcardFile = (
  form: TestArgumentForm,
  files: ReadonlyArray<string>,
): Option.Option<string> =>
  Match.value(form).pipe(
    Match.when(TestArgumentForms.Files, constant(Option.none<string>())),
    Match.when(TestArgumentForms.Package, () =>
      Arr.findFirst(files, hasWildcardDirectory),
    ),
    Match.exhaustive,
  )

/** Whether a file's directory holds `...` anywhere. */
const hasWildcardDirectory = (file: string): boolean =>
  pipe(directoryOf(file), String.includes(packageWildcard))
