// `tl-test`'s checks on text (design, "The runner, `tl-test`", step 1;
// D1, F1, A12; dogfood-10 rulings 3, 10 and 11). Pure: no file is read.
// The entry's words are checked before the launch file is read; the
// files are checked against the chosen command's limit and patterns
// before Runtime looks at the worktree. The command's environment and
// the refusal of the client's own scratch area are decided here too.
// None of this is a boundary: the agent can still put any code in a file
// a pattern allows (design, "Threat model").
import { Array as Arr, Option, Predicate, Result, String, pipe } from "effect"
import picomatch from "picomatch"
import { testPatternOptions } from "../domain/test-commands.ts"
import {
  TestRefusalReasons,
  TestRefused,
  type TestCommandSpec,
  type TestRun,
} from "../domain/test-runs.ts"
export {
  clientScratchPrefix,
  commandEnvironment,
  clientScratchRole,
} from "./test-environment.ts"
export type { Environment } from "./test-environment.ts"

/**
 * The entry's words, once checked: the launch file's path, the command's name
 * and the files.
 */
export interface EntryArguments {
  readonly launchPath: string
  readonly name: string
  readonly files: ReadonlyArray<string>
}

/** Whether one path matches any of a command's patterns. */
export type TestPathMatcher = (path: string) => boolean

/** The characters a component of a plain path may hold (D1). */
const plainComponent = /^[A-Za-z0-9._-]+$/

/** Components that name a directory itself or its parent, never plain (D1). */
const relativeComponents: ReadonlyArray<string> = [".", ".."]

/**
 * The index of the first file among the entry's words, after the launch path
 * and the name.
 */
const firstFileIndex = 2

/** What marks a word as a flag: its first character (D1, F1). */
const flagMark = "-"

/**
 * Checks the words after `tl-test`'s script (C8, D3, A5): the launch
 * file's path, then the name, then the files. Any word after the launch
 * path that begins with `-` is refused as `extra-flag`, before the launch
 * file is read; no name is `no-arguments`.
 */
export const checkEntryArguments = (
  words: ReadonlyArray<string>,
): Result.Result<EntryArguments, TestRefused> =>
  Option.match(Arr.findFirst(Arr.drop(words, 1), isFlag), {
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
 * Compiles a command's patterns once with picomatch (A12): a path
 * matches when any pattern does; no pattern matches nothing. A pattern
 * picomatch cannot compile, such as one above its 65,536 characters,
 * matches nothing rather than throwing, so the check stays total; the
 * launch is refused for it first ({@link uncompilablePattern}).
 */
export const compileTestPatterns = (
  patterns: ReadonlyArray<string>,
): TestPathMatcher => {
  const matchers = Arr.map(patterns, totalPattern)
  return (path) => Arr.some(matchers, matching(path))
}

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
 * Whether `path` is a plain relative path (D1, dogfood-10 ruling 3): one
 * or more components joined by single `/`, each non-empty, not `.` or
 * `..`, and made of `A-Z a-z 0-9 . _ -` only.
 */
export const isPlainTestPath = (path: string): boolean =>
  Arr.every(String.split(path, "/"), isPlainComponent)

/**
 * Why one file may not be passed, if it may not: `leading-dash` for a
 * path that begins with `-`, checked first, since only an argument's
 * first character makes it a flag (F1); then `not-plain-path`; then
 * `no-pattern-match`. A later component may begin with `-`.
 */
export const testFileRefusal = (
  matcher: TestPathMatcher,
  file: string,
): Option.Option<TestRefused> =>
  isFlag(file)
    ? Option.some(refused(TestRefusalReasons.LeadingDash, file))
    : !isPlainTestPath(file)
      ? Option.some(refused(TestRefusalReasons.NotPlainPath, file))
      : matcher(file)
        ? Option.none()
        : Option.some(refused(TestRefusalReasons.NoPatternMatch, file))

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
      onNone: () => Result.fail(refused(TestRefusalReasons.NoArguments, "")),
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
    ? Result.fail(refused(TestRefusalReasons.NoFiles, ""))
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
  Option.getOrElse(Arr.get(files, limit), () => "")

/** A refusal for `reason` concerning `argument`. */
const refused = (reason: TestRefused["reason"], argument: string) =>
  new TestRefused({ reason, argument })

/** Whether a word is a flag: its first character is `-`. */
const isFlag = (word: string): boolean =>
  pipe(word, String.startsWith(flagMark))

/** Whether a command is named `name`. */
const hasName = (name: string) => (spec: TestCommandSpec) => spec.name === name

/**
 * One pattern, compiled with Domain's `testPatternOptions`; the error picomatch
 * throws when it cannot.
 */
const compiledPattern = (
  pattern: string,
): Result.Result<TestPathMatcher, unknown> =>
  Result.try(() => picomatch(pattern, testPatternOptions))

/**
 * One pattern's matcher, or one that matches nothing when the pattern cannot be
 * compiled.
 */
const totalPattern = (pattern: string): TestPathMatcher =>
  Result.getOrElse(compiledPattern(pattern), () => matchesNothing)

/** The matcher of a pattern that cannot be compiled: no path matches it. */
const matchesNothing: TestPathMatcher = () => false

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
      Result.getFailure(compiledPattern(pattern)),
      (cause) =>
        `a file pattern of ${name} cannot be compiled (${messageOf(cause)})`,
    )

/** A thrown value's message, or a stand-in when it carries none. */
const messageOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : "unknown error"

/** Whether one component of a path is plain (D1). */
const isPlainComponent = (component: string): boolean =>
  plainComponent.test(component) && !Arr.contains(relativeComponents, component)

/** Whether a compiled pattern matches `path`. */
const matching = (path: string) => (matches: TestPathMatcher) => matches(path)
