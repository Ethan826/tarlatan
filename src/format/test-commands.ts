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
// runs at launch (src/features/test-launch.ts). An entry's shape, and the
// refusal of a malformed one, are in test-command-shape.ts.
import { Array as Arr, Formatter, Option, Schema, String } from "effect"
import { type ConfiguredTestCommand } from "../domain/test-commands.ts"
import { testLimits } from "../domain/test-runs.ts"
import { exampleField, exampleRefusal } from "./test-command-example.ts"
import { passAsForm } from "./test-command-pass-as.ts"
import { filesFlaw } from "./test-command-patterns.ts"
import {
  areWritten,
  haveCommands,
  testCommandsShapeRefusal,
  type WrittenTestCommand,
} from "./test-command-shape.ts"
import { commandFlaw, nameFlaw } from "./test-command-words.ts"
import {
  envFlaw,
  limitFlaw,
  maxFilesFlaw,
  writablePathsFlaw,
} from "./test-command-settings.ts"

export {
  testCommandsShapeRefusal,
  type CheckedTestCommand,
  type WrittenTestCommand,
} from "./test-command-shape.ts"

/**
 * A test command with its defaults filled in, whose rules are still to be
 * checked: a {@link ConfiguredTestCommand} whose argv may be empty.
 */
export type TestCommandDraft = Omit<ConfiguredTestCommand, "command"> & {
  readonly command: ReadonlyArray<string>
}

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
 * patterns, `env`, the time limit, `maxFiles` and `writablePaths`, then
 * the `example` against the entry's own patterns, named
 * `testCommands[i].example` (dogfood-32 ruling 1). Then a name listed
 * twice is refused.
 */
export const testCommandsRefusal = (
  commands: ReadonlyArray<TestCommandDraft>,
): Option.Option<string> =>
  Option.orElse(firstRefusal(commands), () => duplicateName(commands))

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

/**
 * A written command with its defaults: `env` `{}`, `maxFiles` 50, `passAs`
 * the files form (dogfood-36), `writablePaths` empty; `example` only when
 * written (dogfood-32).
 */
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
  passAs: passAsForm(entry.passAs),
  writablePaths: Option.getOrElse(
    Option.fromNullishOr(entry.writablePaths),
    (): ReadonlyArray<string> => Arr.empty(),
  ),
  ...exampleField(entry.example),
})

/** The first entry's refusal, in order. */
const firstRefusal = (
  commands: ReadonlyArray<TestCommandDraft>,
): Option.Option<string> =>
  Arr.head(Arr.getSomes(Arr.map(commands, commandRefusal)))

/**
 * Why the entry at `index` is refused, if it is: its fields' flaw, named by
 * index and name, then its example's, named as the field.
 */
const commandRefusal = (
  command: TestCommandDraft,
  index: number,
): Option.Option<string> =>
  Option.orElse(entryRefusal(command, index), () =>
    exampleRefusal(command, index),
  )

/** Why the entry at `index` is refused, naming it, if it is. */
const entryRefusal = (
  command: TestCommandDraft,
  index: number,
): Option.Option<string> =>
  Option.map(fieldFlaw(command), (why) =>
    String.ReducerConcat.combineAll([
      `the test command at index ${globalThis.String(index)} `,
      `(${Formatter.formatJson(command.name)}) ${why}`,
    ]),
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
