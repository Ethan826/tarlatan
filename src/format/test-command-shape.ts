// The shape of a `testCommands` entry as the configuration writes it, and
// the refusal of an entry whose shape is malformed, apart from
// test-commands.ts, which checks the rules of entries that have this
// shape. An `example` or `passAs` of the wrong kind is named as its field
// before the shape is decoded (dogfood-32 ruling 1, dogfood-36 ruling 1),
// so the reason names the field rather than the decoder's path.
import {
  Array as Arr,
  Formatter,
  Option,
  Predicate,
  Result,
  Schema,
  String,
} from "effect"
import { exampleTypeRefusal } from "./test-command-example.ts"
import { PassAsToken, passAsRefusal } from "./test-command-pass-as.ts"

/** One test command as the configuration file writes it, before its rules. */
export const WrittenTestCommand = Schema.Struct({
  name: Schema.String,
  command: Schema.Array(Schema.String),
  files: Schema.Array(Schema.String),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  timeLimitSeconds: Schema.Number,
  maxFiles: Schema.optionalKey(Schema.Number),
  writablePaths: Schema.optionalKey(Schema.Array(Schema.String)),
  example: Schema.optionalKey(Schema.String),
  passAs: Schema.optionalKey(PassAsToken),
})
/** One test command as written, before its rules and defaults. */
export type WrittenTestCommand = typeof WrittenTestCommand.Type

/** A written command whose rules passed, so its argv is not empty. */
export type CheckedTestCommand = WrittenTestCommand & {
  readonly command: readonly [string, ...Array<string>]
}

/**
 * The first entry whose shape is malformed, such as a `command` that is a
 * string, naming it by index and, when it has a string `name`, by name
 * (correction 3, finding F6), with the decoder's own reason.
 */
export const testCommandsShapeRefusal = (
  entries: ReadonlyArray<unknown>,
): Option.Option<string> =>
  Arr.head(Arr.getSomes(Arr.map(entries, shapeRefusal)))

/** Narrows a list the rules passed: every command's argv is non-empty. */
export const haveCommands = (
  entries: ReadonlyArray<WrittenTestCommand>,
): entries is ReadonlyArray<CheckedTestCommand> =>
  Arr.every(entries, hasCommand)

/** Whether every entry has a written command's shape. */
export const areWritten = (
  entries: ReadonlyArray<unknown>,
): entries is ReadonlyArray<WrittenTestCommand> =>
  Arr.every(entries, Schema.is(WrittenTestCommand))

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

/**
 * Why the entry at `index` has no written command's shape, naming it, if it
 * has none. An `example` that is not a string, then a `passAs` that is not
 * one of its tokens, is named as its field first.
 */
const shapeRefusal = (entry: unknown, index: number): Option.Option<string> =>
  Option.orElse(
    Option.orElse(exampleTypeRefusal(entry, index), () =>
      passAsRefusal(entry, index),
    ),
    () =>
      Option.map(Result.getFailure(decodeWritten(entry)), (error) =>
        String.ReducerConcat.combineAll([
          `the test command at index ${globalThis.String(index)}`,
          `${nameOf(entry)} is malformed: ${String.trim(error.message)}`,
        ]),
      ),
  )

/** ` ("name")` for an entry whose `name` is a string; empty otherwise. */
const nameOf = (entry: unknown): string => {
  const readName = (written: { name: unknown }) => written.name
  const name = Option.map(
    Option.liftPredicate(entry, Predicate.hasProperty("name")),
    readName,
  )
  return Option.match(Option.filter(name, Predicate.isString), {
    onSome: (text) => ` (${Formatter.formatJson(text)})`,
    onNone: () => String.empty,
  })
}
