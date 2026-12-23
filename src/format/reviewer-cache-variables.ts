// The configuration's optional `reviewerCacheVariables` (dogfood-33 ruling
// 4; owner, 2026-12-09: a configured list, empty by default): environment
// variable names the Codex reviewer gets pointed at
// `<tmp>/cache/<NAME>`, for tools whose cache ignores `XDG_CACHE_HOME`,
// such as `["GOCACHE", "GOLANGCI_LINT_CACHE"]`. Decoded as strictly as
// the rest of the file: a value that is not a list refuses the whole
// file, and so does an element that is not a string, not 1 to 64
// characters of `[A-Z0-9_]` starting with a letter or `_`, a name the
// review sets itself or `HOME`, `CODEX_HOME` or `PATH`, a name starting
// `GIT_`, `CODEX_` or `OPENAI_`, which the reviewer's environment strips
// (owner, F10), or a repeat; the reason names the element's index, a
// repeat's own. Not part of the target binding. Apart from
// tarlatan-config.ts so that module stays within its length.
import {
  Array as Arr,
  Boolean as Bool,
  Option,
  Result,
  Schema,
  String,
} from "effect"
import {
  reservedCacheVariableNames,
  reservedCacheVariablePrefixes,
} from "../domain/review-temporary.ts"
import { indexedPath } from "./config-fields.ts"

/** The names decoded so far, or the first reason one was refused. */
export type NamesFound = Result.Result<ReadonlyArray<string>, string>

/** What the configuration's `reviewerCacheVariables` gives it. */
export interface ConfigReviewerCacheVariables {
  /**
   * The names the Codex reviewer's environment points at
   * `<tmp>/cache/<NAME>`, in the file's order; empty when the key is
   * absent (dogfood-33 ruling 4). Not part of the target binding.
   */
  readonly reviewerCacheVariables: ReadonlyArray<string>
}

/** The path the reasons name the list by. */
const listPath = "reviewerCacheVariables"

/** A variable name: upper-case letters, digits and `_`, 1 to 64 long. */
const variableName = /^[A-Z_][A-Z0-9_]{0,63}$/

/** What a name must be, as the reasons say it. */
const nameExpected = String.ReducerConcat.combineAll([
  "expected 1 to 64 characters of A-Z, 0-9 and _, ",
  "starting with a letter or _",
])

/** Decodes a list. */
const decodeList = Schema.decodeUnknownResult(Schema.Array(Schema.Unknown))

/** Decodes a name. */
const decodeName = Schema.decodeUnknownResult(
  Schema.String.check(Schema.isPattern(variableName)),
)

/**
 * Decodes the configuration's `reviewerCacheVariables` value, `undefined`
 * when the key is absent, into the names, empty when absent. Fails with
 * the reason: `reviewerCacheVariables: expected an array`, or
 * `reviewerCacheVariables[<i>]: ` and one of the name rule, `reserved
 * name "<NAME>"`, `reserved prefix "<PREFIX>"` or `duplicate "<NAME>"`.
 */
export const decodeReviewerCacheVariables = (value: unknown): NamesFound =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: noNames,
    onSome: namesOf,
  })

/** No name decoded yet. */
const noNames = (): NamesFound => Result.succeed(Arr.empty())

/** The names of a present list, refused as the module says. */
const namesOf = (value: unknown): NamesFound =>
  Result.flatMap(
    Result.mapError(decodeList(value), () => `${listPath}: expected an array`),
    (elements) => Arr.reduce(elements, noNames(), nameAdded),
  )

/** The names so far with the element at `index` checked and added. */
const nameAdded = (
  found: NamesFound,
  value: unknown,
  index: number,
): NamesFound =>
  Result.flatMap(found, (names) =>
    Result.mapError(
      Result.flatMap(nameOf(value), (name) => uniquelyAdded(names, name)),
      (reason) => `${indexedPath(listPath, index)}: ${reason}`,
    ),
  )

/** The element as a name, or the first rule it breaks. */
const nameOf = (value: unknown): Result.Result<string, string> =>
  Result.flatMap(
    Result.mapError(decodeName(value), () => nameExpected),
    unreserved,
  )

/** `name` unless it is reserved or starts with a reserved prefix. */
const unreserved = (name: string): Result.Result<string, string> =>
  Bool.match(Arr.contains(reservedCacheVariableNames, name), {
    onTrue: () => Result.fail(`reserved name "${name}"`),
    onFalse: () => unprefixed(name),
  })

/** `name` unless it starts with a reserved prefix. */
const unprefixed = (name: string): Result.Result<string, string> =>
  Option.match(Arr.findFirst(reservedCacheVariablePrefixes, prefixOf(name)), {
    onNone: () => Result.succeed(name),
    onSome: (prefix) => Result.fail(`reserved prefix "${prefix}"`),
  })

/** Whether `prefix` starts `name`. */
const prefixOf =
  (name: string) =>
  (prefix: string): boolean =>
    String.startsWith(prefix)(name)

/** `name` after `names`, refused when it is already there. */
const uniquelyAdded = (
  names: ReadonlyArray<string>,
  name: string,
): NamesFound =>
  Bool.match(Arr.contains(names, name), {
    onTrue: (): NamesFound => Result.fail(`duplicate "${name}"`),
    onFalse: (): NamesFound => Result.succeed(Arr.append(names, name)),
  })
