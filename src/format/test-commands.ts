// The test commands the owner's configuration may name (design
// 2026-11-30-agent-run-tests-design.md, "Configuration"; dogfood-11
// ruling 1): an optional list, each entry a name the agent types, an argv
// array, the file patterns it may pass, fixed environment additions, a
// time limit, a file count and the cache paths the runner may write. One
// rule refuses a malformed list in two places, as for check commands
// (check-command.ts): the configuration decoder, which refuses the whole
// list naming the entry, and the profile, as a second guard.
//
// The rules are typo guards, not a boundary (A15): an agent can still
// put any code in a file a pattern allows, and the Bash sandbox is the
// guard. The cache-root check of `writablePaths` needs the file system and
// runs at launch (src/features/test-launch.ts).
import {
  Array as Arr,
  Formatter,
  Option,
  Predicate,
  Record,
  Result,
  Schema,
  String,
  pipe,
} from "effect"
import picomatch from "picomatch"
import { foldedCase, isPlainAbsolutePath } from "../domain/path-containment.ts"
import {
  type ConfiguredTestCommand,
  testPatternOptions,
} from "../domain/test-commands.ts"
import { TestCommandSpec, testLimits } from "../domain/test-runs.ts"

/** One test command as the configuration file writes it, before its rules. */
const WrittenTestCommand = Schema.Struct({
  name: Schema.String,
  command: Schema.Array(Schema.String),
  files: Schema.Array(Schema.String),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  timeLimitSeconds: Schema.Number,
  maxFiles: Schema.optionalKey(Schema.Number),
  writablePaths: Schema.optionalKey(Schema.Array(Schema.String)),
})
/** One test command as written, before its rules and defaults. */
export type WrittenTestCommand = typeof WrittenTestCommand.Type

/**
 * A test command with its defaults filled in, whose rules are still to be
 * checked: a {@link ConfiguredTestCommand} whose argv may be empty.
 */
export type TestCommandDraft = Omit<ConfiguredTestCommand, "command"> & {
  readonly command: ReadonlyArray<string>
}

/** A written command whose rules passed, so its argv is not empty. */
export type CheckedTestCommand = WrittenTestCommand & {
  readonly command: readonly [string, ...Array<string>]
}

/** The longest word of a command, in characters, as for a check command. */
const maxWordLength = 200

/** A command's name: a lowercase letter, then lowercase letters, digits and hyphens. */
const plainName = /^[a-z][a-z0-9-]*$/

/** A command word: the check commands' characters without the space (A15). */
const plainWord = /^[A-Za-z0-9._/:=@+-]+$/

/**
 * An extended glob: one of picomatch's extglob markers `@`, `+`, `*`, `?`
 * and `!` before `(`, which ruling 1 refuses though the shared options
 * read it as plain text. Only this form is refused, so a character class
 * such as `[a+]` stays accepted (correction 5, finding F5).
 */
const extendedGlob = /[@+*?!]\(/

/** What a pattern may not begin with: an absolute path, a flag, or a wildcard that could match one (D1, F1). */
const patternStarts: ReadonlyArray<readonly [string, string]> = [
  ["/", "is absolute"],
  ["-", "starts with -"],
  ["*", "starts with a wildcard"],
  ["?", "starts with a wildcard"],
  ["[", "starts with a wildcard"],
]

/** A variable's name: a letter or underscore, then letters, digits and underscores. */
const plainVariable = /^[A-Za-z_][A-Za-z0-9_]*$/

/** A variable's value: the check commands' characters without the space. */
const plainValue = /^[A-Za-z0-9._/:=@+-]*$/

/** Variables `env` may not set, in any case (A15; design "Network reach"). */
const reservedVariables: ReadonlyArray<string> = [
  "TMPDIR",
  "TMP",
  "TEMP",
  "HOME",
  "PATH",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
]

/** Prefixes of Node's and Bun's own switches, which `env` may not set, in any case. */
const runtimeSwitchPrefixes: ReadonlyArray<string> = ["NODE_", "BUN_"]

/** The one runtime switch `env` may set: Node's use of the sandbox's proxy (design "Network reach"). */
const proxySwitch = "NODE_USE_ENV_PROXY"

/** Program basenames a command may not run: a typo guard, not a boundary (A15). */
const refusedPrograms: ReadonlyArray<string> = ["git", "curl", "env"]

/** Narrows a list the rules passed: every command's argv is non-empty. */
const haveCommands = (
  entries: ReadonlyArray<WrittenTestCommand>,
): entries is ReadonlyArray<CheckedTestCommand> =>
  Arr.every(entries, hasCommand)

/** Whether a written command's argv is non-empty. */
const hasCommand = (entry: WrittenTestCommand): boolean =>
  Arr.isReadonlyArrayNonEmpty(entry.command)

/**
 * Decodes one entry's shape as the configuration decodes the file: an
 * unknown key is refused too.
 */
const decodeWritten = Schema.decodeUnknownResult(WrittenTestCommand, {
  onExcessProperty: "error",
})

/** Whether every entry has a written command's shape. */
const areWritten = (
  entries: ReadonlyArray<unknown>,
): entries is ReadonlyArray<WrittenTestCommand> =>
  Arr.every(entries, Schema.is(WrittenTestCommand))

/**
 * The first entry whose shape is malformed, such as a `command` that is a
 * string, naming it by index and, when it has a string `name`, by name
 * (correction 3, finding F6), with the decoder's own reason.
 */
export const testCommandsShapeRefusal = (
  entries: ReadonlyArray<unknown>,
): Option.Option<string> =>
  Arr.head(Arr.getSomes(Arr.map(entries, shapeRefusal)))

/** Why the entry at `index` has no written command's shape, naming it, if it has none. */
const shapeRefusal = (entry: unknown, index: number): Option.Option<string> =>
  Option.map(
    Result.getFailure(decodeWritten(entry)),
    (error) =>
      `the test command at index ${globalThis.String(index)}${nameOf(entry)} is malformed: ${String.trim(error.message)}`,
  )

/** ` ("name")` for an entry whose `name` is a string; empty otherwise. */
const nameOf = (entry: unknown): string =>
  Predicate.hasProperty(entry, "name") && Predicate.isString(entry.name)
    ? ` (${Formatter.formatJson(entry.name)})`
    : ""

/**
 * The `testCommands` field of the configuration: a list refused whole,
 * with a reason naming the entry, when an entry's shape is malformed
 * ({@link testCommandsShapeRefusal}) or {@link testCommandsRefusal}
 * refuses it with every default filled in (dogfood-11 ruling 1).
 */
export const TestCommandsField = Schema.Array(Schema.Unknown)
  .check(
    Schema.makeFilter((entries: ReadonlyArray<unknown>) =>
      Option.getOrElse(
        testCommandsShapeRefusal(entries),
        (): string | true => true,
      ),
    ),
  )
  .pipe(Schema.refine(areWritten))
  .check(
    Schema.makeFilter((entries: ReadonlyArray<WrittenTestCommand>) =>
      Option.getOrElse(
        testCommandsRefusal(Arr.map(entries, draftOf)),
        (): string | true => true,
      ),
    ),
  )
  .pipe(Schema.refine(haveCommands))

/** The field as decoded: commands whose rules passed. */
export type TestCommandsField = typeof TestCommandsField.Type

/** The decoded field as configured test commands, every default filled in. */
export const configuredTestCommands = (
  entries: TestCommandsField,
): ReadonlyArray<ConfiguredTestCommand> =>
  Arr.map(entries, (entry) => ({ ...draftOf(entry), command: entry.command }))

/**
 * The first refusal of a test command list, naming the entry by index and
 * name, or none when it passes (dogfood-11 ruling 1). Entries are checked
 * in order, each field in order: the name, the argv and its program, the
 * patterns, `env`, the time limit, `maxFiles` and `writablePaths`. Then a
 * name listed twice is refused.
 */
export const testCommandsRefusal = (
  commands: ReadonlyArray<TestCommandDraft>,
): Option.Option<string> =>
  Option.orElse(Arr.head(Arr.getSomes(Arr.map(commands, entryRefusal))), () =>
    duplicateName(commands),
  )

/** A written command with its defaults: `env` `{}`, `maxFiles` 50, `writablePaths` empty. */
const draftOf = (entry: WrittenTestCommand): TestCommandDraft => ({
  name: entry.name,
  command: entry.command,
  files: entry.files,
  env: Option.getOrElse(Option.fromNullishOr(entry.env), () => ({})),
  timeLimitSeconds: entry.timeLimitSeconds,
  maxFiles: Option.getOrElse(
    Option.fromNullishOr(entry.maxFiles),
    () => testLimits.defaultMaxFiles,
  ),
  writablePaths: Option.getOrElse(
    Option.fromNullishOr(entry.writablePaths),
    (): ReadonlyArray<string> => [],
  ),
})

/** Why the entry at `index` is refused, naming it, if it is. */
const entryRefusal = (
  command: TestCommandDraft,
  index: number,
): Option.Option<string> =>
  Option.map(
    fieldFlaw(command),
    (why) =>
      `the test command at index ${globalThis.String(index)} (${Formatter.formatJson(command.name)}) ${why}`,
  )

/** The first flaw of one entry's fields, in order. */
const fieldFlaw = (command: TestCommandDraft): Option.Option<string> =>
  Arr.head(
    Arr.getSomes([
      nameFlaw(command.name),
      commandFlaw(command.command),
      filesFlaw(command.files),
      envFlaw(command.env),
      limitFlaw(command.timeLimitSeconds),
      maxFilesFlaw(command.maxFiles),
      writablePathsFlaw(command.writablePaths),
    ]),
  )

/** A name that is not a lowercase letter then lowercase letters, digits and hyphens. */
const nameFlaw = (name: string): Option.Option<string> =>
  plainName.test(name)
    ? Option.none()
    : Option.some(
        "has a name other than a lowercase letter then lowercase letters, digits and -",
      )

/** An empty argv, a refused word, or a refused program. */
const commandFlaw = (command: ReadonlyArray<string>): Option.Option<string> =>
  Option.match(Arr.head(command), {
    onNone: () => Option.some("has an empty command"),
    onSome: (program) =>
      Option.orElse(Arr.head(Arr.getSomes(Arr.map(command, wordFlaw))), () =>
        programFlaw(program),
      ),
  })

/** One argv word that is empty, too long, or holds a character other than letters, digits and `._/:=@+-`. */
const wordFlaw = (word: string): Option.Option<string> =>
  String.isEmpty(word)
    ? Option.some("has an empty word in its command")
    : String.length(word) > maxWordLength
      ? Option.some(
          `has a command word longer than ${globalThis.String(maxWordLength)} characters`,
        )
      : plainWord.test(word)
        ? Option.none()
        : Option.some(
            `has the command word ${Formatter.formatJson(word)}, holding a character other than letters, digits and ._/:=@+-`,
          )

/** A program whose basename is `git`, `curl` or `env`. */
const programFlaw = (program: string): Option.Option<string> =>
  Option.map(
    Option.filter(Option.some(basenameOf(program)), isRefusedProgram),
    (name) => `runs ${name}`,
  )

/**
 * Whether a program's basename is one the rules refuse, in any letter
 * case: on a case-insensitive volume `/usr/bin/GIT` runs git (correction
 * 4, finding F4).
 */
const isRefusedProgram = (name: string): boolean =>
  Arr.contains(refusedPrograms, foldedCase(name))

/**
 * A program's basename: the last `/`-separated segment that is neither
 * empty nor `.`, so `/usr/bin/git/`, `CURL//` and `git/.` name `git` and
 * `CURL` as basename(1) does (correction 5, finding F4). Empty for a path
 * with no such segment.
 */
const basenameOf = (path: string): string =>
  Option.getOrElse(
    Arr.last(Arr.filter(String.split(path, "/"), isNamedSegment)),
    () => "",
  )

/** Whether a path segment names an entry: not empty and not `.`. */
const isNamedSegment = (segment: string): boolean =>
  String.isNonEmpty(segment) && segment !== "."

/** No pattern, or a refused one. */
const filesFlaw = (files: ReadonlyArray<string>): Option.Option<string> =>
  Arr.isReadonlyArrayEmpty(files)
    ? Option.some("has no file patterns")
    : Option.map(
        Arr.head(Arr.getSomes(Arr.map(files, patternFlaw))),
        ([pattern, why]) =>
          `has the file pattern ${Formatter.formatJson(pattern)}, which ${why}`,
      )

/** Why one pattern is refused, with the pattern, if it is. */
const patternFlaw = (
  pattern: string,
): Option.Option<readonly [string, string]> =>
  Option.map(patternWhy(pattern), (why) => [pattern, why] as const)

/**
 * The first rule one pattern breaks (D1, A12; dogfood-11 ruling 1). The
 * rules on how a pattern begins apply to the pattern as picomatch matches
 * it, every leading `./` removed ({@link effectivePattern}), so `./*` and
 * `./-file` are refused as `*` and `-file` are (correction 4, finding F3).
 */
const patternWhy = (pattern: string): Option.Option<string> => {
  const effective = effectivePattern(pattern)
  return String.isEmpty(effective)
    ? Option.some("is empty")
    : Option.orElse(
        Option.map(
          Arr.findFirst(patternStarts, ([start]) =>
            String.startsWith(start)(effective),
          ),
          ([, why]) => why,
        ),
        () => patternBodyWhy(pattern),
      )
}

/** The prefix picomatch removes from a pattern before matching. */
const currentDirectoryPrefix = "./"

/**
 * A pattern with every leading `./` removed, a self tail call: what
 * picomatch matches, since it strips that prefix (correction 4, finding
 * F3). Removing every repeat, not only the first picomatch strips, is the
 * stricter reading.
 */
const effectivePattern = (pattern: string): string =>
  pipe(pattern, String.startsWith(currentDirectoryPrefix))
    ? effectivePattern(
        String.slice(String.length(currentDirectoryPrefix))(pattern),
      )
    : pattern

/**
 * A brace, a negation, an extended glob, a `..` component, or a pattern
 * picomatch cannot compile: ruling 1's rules and no others, so a pattern
 * they pass that compiles, such as `test/[a+].ts`, is accepted (correction
 * 5, finding F5).
 */
const patternBodyWhy = (pattern: string): Option.Option<string> =>
  String.includes("{")(pattern) || String.includes("}")(pattern)
    ? Option.some("holds a brace")
    : String.includes("!")(pattern)
      ? Option.some("holds !")
      : extendedGlob.test(pattern)
        ? Option.some("holds an extended glob")
        : Arr.contains(String.split(pattern, "/"), "..")
          ? Option.some("holds a .. component")
          : compileWhy(pattern)

/**
 * picomatch's options for the compile check: Domain's, with `debug`, so a
 * pattern whose regular expression is invalid, such as the range
 * `[z-a]`, throws instead of silently becoming a pattern that never
 * matches (review finding F5). `debug` only changes that.
 */
const compileCheckOptions = { ...testPatternOptions, debug: true } as const

/** Why picomatch cannot compile a pattern with Domain's options, if it cannot. */
const compileWhy = (pattern: string): Option.Option<string> =>
  Result.isSuccess(Result.try(() => picomatch(pattern, compileCheckOptions)))
    ? Option.none()
    : Option.some("cannot be compiled")

/** The first `env` entry with a refused name or value. */
const envFlaw = (
  env: Record.ReadonlyRecord<string, string>,
): Option.Option<string> =>
  Arr.head(Arr.getSomes(Arr.map(Record.toEntries(env), variableFlaw)))

/** Why one variable may not be set, if it may not. */
const variableFlaw = ([name, value]: readonly [
  string,
  string,
]): Option.Option<string> =>
  !plainVariable.test(name)
    ? Option.some(
        `sets the variable ${Formatter.formatJson(name)}, which is not a plain name`,
      )
    : isReserved(name)
      ? Option.some(`sets ${name}, which tl-test or the sandbox sets`)
      : plainValue.test(value)
        ? Option.none()
        : Option.some(
            `sets ${name} to a value holding a character other than letters, digits and ._/:=@+-`,
          )

/** Whether a name, in any case, is reserved or a Node or Bun switch other than {@link proxySwitch}. */
const isReserved = (name: string): boolean => {
  const upper = String.toUpperCase(name)
  return (
    Arr.contains(reservedVariables, upper) ||
    (name !== proxySwitch && Arr.some(runtimeSwitchPrefixes, startsOf(upper)))
  )
}

/** Whether `name` starts with a prefix. */
const startsOf = (name: string) => (prefix: string) =>
  pipe(name, String.startsWith(prefix))

/** A time limit that is not a whole number of seconds from 1 to 540. */
const limitFlaw = (seconds: number): Option.Option<string> =>
  Schema.is(TestCommandSpec.fields.timeLimitSeconds)(seconds)
    ? Option.none()
    : Option.some(
        `has timeLimitSeconds ${globalThis.String(seconds)}, not a whole number from 1 to ${globalThis.String(testLimits.maxTimeLimitSeconds)}`,
      )

/** A file count that is not a whole number from 1. */
const maxFilesFlaw = (count: number): Option.Option<string> =>
  Schema.is(TestCommandSpec.fields.maxFiles)(count)
    ? Option.none()
    : Option.some(
        `has maxFiles ${globalThis.String(count)}, not a whole number from 1`,
      )

/** The first `writablePaths` entry that is not a plain absolute path. */
const writablePathsFlaw = (
  paths: ReadonlyArray<string>,
): Option.Option<string> =>
  Option.map(
    Arr.findFirst(paths, (path) => !isPlainAbsolutePath(path)),
    (path) =>
      `has the writable path ${Formatter.formatJson(path)}, which is not a plain absolute path`,
  )

/** The first name listed twice, if any. */
const duplicateName = (
  commands: ReadonlyArray<TestCommandDraft>,
): Option.Option<string> =>
  Option.map(
    Arr.findFirst(commands, (command, index) =>
      Arr.some(
        Arr.take(commands, index),
        (earlier) => earlier.name === command.name,
      ),
    ),
    (command) =>
      `the test command ${Formatter.formatJson(command.name)} is listed twice`,
  )
