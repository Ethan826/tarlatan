// The field readers of a strict configuration block (dogfood-26 ruling 1),
// apart from tarlatan-config-checks.ts so that module holds only the
// block's own rules: a JSON object's fields with no unknown key, a string,
// a list, and an argv whose words are never empty and never hold a NUL.
// Each refusal is a reason that names the path it is about.
import {
  Array as Arr,
  Option,
  Predicate,
  Record,
  Result,
  Schema,
  String,
} from "effect"
import type { CheckArgv } from "../domain/check-endings.ts"

/** A decoded JSON object's fields. */
export type Fields = Record.ReadonlyRecord<string, unknown>

/** The NUL character, which no argument of a process can carry. */
const nul = "\u0000"

/** Decodes a JSON object's fields. */
const decodeObject = Schema.decodeUnknownResult(
  Schema.Record(Schema.String, Schema.Unknown),
)

/** Decodes a JSON array. */
const decodeList = Schema.decodeUnknownResult(Schema.Array(Schema.Unknown))

/** Decodes an array of strings. */
const decodeWords = Schema.decodeUnknownResult(Schema.Array(Schema.String))

/**
 * `value`'s fields at `path` when it is a JSON object holding only `keys`;
 * otherwise the reason, naming the first unknown key:
 * `<path>: expected an object` or `<path>: unknown key <k>`.
 */
export const knownFields = (
  path: string,
  value: unknown,
  keys: ReadonlyArray<string>,
): Result.Result<Fields, string> =>
  Result.flatMap(objectAt(path, value), (fields) =>
    Option.match(Arr.findFirst(Record.keys(fields), unknownIn(keys)), {
      onNone: () => Result.succeed(fields),
      onSome: (key) => Result.fail(`${path}: unknown key ${key}`),
    }),
  )

/** The string at `key`, or `<path>: expected a string`. */
export const stringAt = (
  path: string,
  fields: Fields,
  key: string,
): Result.Result<string, string> =>
  Option.match(Option.filter(Record.get(fields, key), Predicate.isString), {
    onNone: () => Result.fail(`${path}: expected a string`),
    onSome: (text) => Result.succeed(text),
  })

/** The JSON array at `key`, or the schema's failure when it is not one. */
export const listAt = (fields: Fields, key: string) =>
  decodeList(Option.getOrUndefined(Record.get(fields, key)))

/**
 * The argv at `<path>.argv`: an array of strings with at least one word,
 * none of them empty or holding a NUL, which no process argument can
 * carry. Otherwise the reason: `expected an array of strings`, `expected
 * at least one word`, or `<path>.argv[<i>]: empty word` or `holds a NUL`
 * for the first such word.
 */
export const argvAt = (
  path: string,
  fields: Fields,
): Result.Result<CheckArgv, string> => {
  const at = `${path}.argv`
  return Result.flatMap(
    Result.mapError(
      decodeWords(Option.getOrUndefined(Record.get(fields, "argv"))),
      () => `${at}: expected an array of strings`,
    ),
    (words) =>
      Arr.match(words, {
        onEmpty: () => Result.fail(`${at}: expected at least one word`),
        onNonEmpty: (some) => wordsChecked(at, some),
      }),
  )
}

/** The path of the entry at `index` under `path`: `<path>[<index>]`. */
export const indexedPath = (path: string, index: number): string =>
  `${path}[${globalThis.String(index)}]`

/** Whether `key` is not among `keys`. */
const unknownIn =
  (keys: ReadonlyArray<string>) =>
  (key: string): boolean =>
    !Arr.contains(keys, key)

/** `value` as a JSON object's fields, or the reason at `path`. */
const objectAt = (
  path: string,
  value: unknown,
): Result.Result<Fields, string> =>
  Arr.isArray(value)
    ? Result.fail(`${path}: expected an object`)
    : Result.mapError(decodeObject(value), () => `${path}: expected an object`)

/** `words` when none is empty or holds a NUL; else the first one's reason. */
const wordsChecked = (
  path: string,
  words: Arr.NonEmptyReadonlyArray<string>,
): Result.Result<CheckArgv, string> =>
  Option.match(Arr.head(Arr.getSomes(Arr.map(words, wordFlaw(path)))), {
    onNone: () => Result.succeed(words),
    onSome: (reason) => Result.fail(reason),
  })

/** Why the word at `index` is refused, with its path; none when it is not. */
const wordFlaw =
  (path: string) =>
  (word: string, index: number): Option.Option<string> =>
    Option.map(wordReason(word), reasonAt(indexedPath(path, index)))

/** `reason` prefixed with the path it is about. */
const reasonAt =
  (path: string) =>
  (reason: string): string =>
    `${path}: ${reason}`

/** Why a word is refused: it is empty, or it holds a NUL; none otherwise. */
const wordReason = (word: string): Option.Option<string> =>
  String.isEmpty(word)
    ? Option.some("empty word")
    : String.includes(nul)(word)
      ? Option.some("holds a NUL")
      : Option.none()
