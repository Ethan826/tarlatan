// `tl-test`'s checks on text (design, "The runner, `tl-test`", step 1;
// D1, F1, A12; dogfood-10 rulings 3, 10 and 11). Pure: no file is read.
// The entry's words are checked before the launch file is read; the
// files are checked against the chosen command's limit and patterns
// before Runtime looks at the worktree. The command's environment and
// the refusal of the client's own scratch area are decided here too.
// None of this is a boundary: the agent can still put any code in a file
// a pattern allows (design, "Threat model"). The check of one file is
// Domain's (test-file-check.ts; dogfood-32 ruling 1), re-exported here
// with its names unchanged.
import { Array as Arr, Option, Predicate, Result, String } from "effect"
import {
  compiledTestPattern,
  compileTestPatterns,
  isTestFlag,
  testFileRefusal,
} from "../domain/test-file-check.ts"
import {
  TestRefusalReasons,
  TestRefused,
  type TestCommandSpec,
  type TestRun,
} from "../domain/test-runs.ts"

export {
  compileTestPatterns,
  isPlainTestPath,
  testFileRefusal,
  type TestPathMatcher,
} from "../domain/test-file-check.ts"

/**
 * The entry's words, once checked: the launch file's path, the command's name
 * and the files.
 */
export interface EntryArguments {
  readonly launchPath: string
  readonly name: string
  readonly files: ReadonlyArray<string>
}

/**
 * The index of the first file among the entry's words, after the launch path
 * and the name.
 */
const firstFileIndex = 2

/**
 * Checks the words after `tl-test`'s script (C8, D3, A5): the launch
 * file's path, then the name, then the files. Any word after the launch
 * path that begins with `-` is refused as `extra-flag`, before the launch
 * file is read; no name is `no-arguments`.
 */
export const checkEntryArguments = (
  words: ReadonlyArray<string>,
): Result.Result<EntryArguments, TestRefused> =>
  Option.match(Arr.findFirst(Arr.drop(words, 1), isTestFlag), {
    onSome: (flag) => Result.fail(refused(TestRefusalReasons.ExtraFlag, flag)),
    onNone: () => entryOf(words),
  })

/**
 * Checks a run's name and files on text alone (design step 1, D1): the
 * name must be configured, there must be at least one file and at most
 * the command's `maxFiles`, and each file must pass
 * {@link testFileRefusal} against the command's patterns. The first
 * refusal wins.
 */
export const checkTestArguments = (
  specs: ReadonlyArray<TestCommandSpec>,
  name: string,
  files: ReadonlyArray<string>,
): Result.Result<TestRun, TestRefused> =>
  Option.match(Arr.findFirst(specs, hasName(name)), {
    onNone: () => Result.fail(refused(TestRefusalReasons.UnknownCommand, name)),
    onSome: (spec) => checkFiles(spec, files),
  })

/**
 * Why the first pattern of the launch's commands that picomatch cannot
 * compile fails, naming its command, if one cannot (A12, review finding
 * F3 of correction 2). Program refuses such a launch as DID NOT START
 * when it reads the launch file, before any argument is checked.
 */
export const uncompilablePattern = (
  specs: ReadonlyArray<TestCommandSpec>,
): Option.Option<string> => Arr.head(Arr.flatMap(specs, compileFailures))

/**
 * Reads the launch path, the name and the files once no word after the launch
 * path is a flag.
 */
const entryOf = (
  words: ReadonlyArray<string>,
): Result.Result<EntryArguments, TestRefused> =>
  Option.match(
    Option.all({ launchPath: Arr.get(words, 0), name: Arr.get(words, 1) }),
    {
      onNone: () =>
        Result.fail(refused(TestRefusalReasons.NoArguments, String.empty)),
      onSome: (named) =>
        Result.succeed({ ...named, files: Arr.drop(words, firstFileIndex) }),
    },
  )

/** Checks the count of files, then each file, for the chosen command. */
const checkFiles = (
  spec: TestCommandSpec,
  files: ReadonlyArray<string>,
): Result.Result<TestRun, TestRefused> =>
  Arr.isReadonlyArrayEmpty(files)
    ? Result.fail(refused(TestRefusalReasons.NoFiles, String.empty))
    : Arr.length(files) > spec.maxFiles
      ? Result.fail(
          refused(
            TestRefusalReasons.TooManyFiles,
            firstBeyond(files, spec.maxFiles),
          ),
        )
      : eachFile(spec, files)

/** The run, or the first file's refusal against the command's patterns. */
const eachFile = (
  spec: TestCommandSpec,
  files: ReadonlyArray<string>,
): Result.Result<TestRun, TestRefused> => {
  const matcher = compileTestPatterns(spec.files)
  const refusalOf = (file: string) => testFileRefusal(matcher, file)
  return Option.match(Arr.head(Arr.getSomes(Arr.map(files, refusalOf))), {
    onNone: () => Result.succeed({ spec, files }),
    onSome: Result.fail,
  })
}

/** The first file past the limit, which the `too-many-files` refusal names. */
const firstBeyond = (files: ReadonlyArray<string>, limit: number): string =>
  Option.getOrElse(Arr.get(files, limit), () => String.empty)

/** A refusal for `reason` concerning `argument`. */
const refused = (reason: TestRefused["reason"], argument: string) =>
  new TestRefused({ reason, argument })

/** Whether a command is named `name`. */
const hasName = (name: string) => (spec: TestCommandSpec) => spec.name === name

/**
 * Why each of one command's patterns that cannot be compiled fails, naming the
 * command.
 */
const compileFailures = (spec: TestCommandSpec): ReadonlyArray<string> =>
  Arr.getSomes(Arr.map(spec.files, compileFailure(spec.name)))

/** Why one pattern of the command `name` cannot be compiled, if it cannot. */
const compileFailure =
  (name: string) =>
  (pattern: string): Option.Option<string> =>
    Option.map(
      Result.getFailure(compiledTestPattern(pattern)),
      (cause) =>
        `a file pattern of ${name} cannot be compiled (${messageOf(cause)})`,
    )

/** A thrown value's message, or a stand-in when it carries none. */
const messageOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : "unknown error"
