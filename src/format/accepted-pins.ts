// The configuration's optional `acceptedPins` (dogfood-29 rulings 1 and
// 2): a list of `{ "client": "codex", "version": "codex-cli X.Y.Z",
// "note": "<why>" }`, the Codex versions the owner accepted beside the
// verified one, each with an optional `"model"` since dogfood-31 (ruling
// 2), the model it is accepted with. Decoded as strictly as the rest of
// the file: a value that is not a list, an entry that is not an object,
// an unknown or missing key, a client other than Codex (Claude has no
// verified version to depart from), a version `codex --version` would
// not print, a note that breaks a change's note rules (`ChangeNote`), a
// malformed model, or a (version, model) pair given twice, an absent
// model counting as the verified one, refuses the whole file, the reason
// naming `acceptedPins` and the entry's index. Not part of the target
// binding. Apart from tarlatan-config.ts so that module stays within its
// length.
import {
  Array as Arr,
  Boolean as Bool,
  Option,
  Predicate,
  Record,
  Result,
  Schema,
  String,
} from "effect"
import type { AcceptedPin } from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { ChangeNote } from "../domain/change-events.ts"
import { defaultCodexModel, entryModel } from "../domain/codex-model.ts"
import { type Fields, indexedPath, knownFields } from "./config-fields.ts"
import { modelAt } from "./config-models.ts"

/** The entries decoded so far, or the first reason one was refused. */
type EntriesFound = Result.Result<ReadonlyArray<AcceptedPin>, string>

/** What the configuration's `acceptedPins` gives the decoded configuration. */
export interface ConfigAcceptedPins {
  /**
   * The Codex versions the owner accepted, in the file's order; empty when
   * the key is absent (dogfood-29 ruling 1). Not part of the target
   * binding.
   */
  readonly acceptedPins: ReadonlyArray<AcceptedPin>
}

/** The path the reasons name the list by. */
const acceptedPath = "acceptedPins"

/** One part of a version: digits with no leading zero. */
const versionNumber = "(0|[1-9][0-9]*)"

/** One pre-release identifier: letters and digits, never empty. */
const preReleasePart = "[A-Za-z0-9]+"

/** The keys an entry must hold, each exactly once. */
const entryKeys: ReadonlyArray<string> = ["client", "version", "note"]

/** The key an entry may hold besides them (dogfood-31 ruling 2). */
const modelKey = "model"

/** Every key an entry may hold. */
const allowedKeys: ReadonlyArray<string> = [...entryKeys, modelKey]

/**
 * A Codex version as `codex --version` prints it: `codex-cli
 * <major>.<minor>.<patch>`, each part digits with no leading zero,
 * optionally `-` and a pre-release of letters, digits and dots: one or
 * more identifiers of letters and digits, separated by single dots, so
 * no identifier is empty (`0.174.0-.` and `0.174.0-alpha..2` are refused).
 */
const CodexVersion = Schema.String.check(
  Schema.isPattern(
    new RegExp(
      String.ReducerConcat.combineAll([
        `^codex-cli ${versionNumber}\\.${versionNumber}\\.${versionNumber}`,
        `(-${preReleasePart}(\\.${preReleasePart})*)?$`,
      ]),
    ),
  ),
)

/** Decodes a list. */
const decodeList = Schema.decodeUnknownResult(Schema.Array(Schema.Unknown))

/** Decodes a version. */
const decodeVersion = Schema.decodeUnknownResult(CodexVersion)

/** Decodes a note. */
const decodeNote = Schema.decodeUnknownResult(ChangeNote)

/** What a version must be, as the reasons say it. */
const versionExpected =
  "expected codex-cli <major>.<minor>.<patch>[-<pre-release>]"

/**
 * Decodes the configuration's `acceptedPins` value, `undefined` when the
 * key is absent, into the entries, empty when absent. Fails with the
 * reason: `acceptedPins: expected an array`, `acceptedPins[1]: unknown key
 * probe`, `acceptedPins[0]: missing key note`, `acceptedPins[0].client:
 * expected "codex"`, `acceptedPins[2].version: duplicate "<version>"`, and
 * so on; a duplicate is reported at the later entry.
 */
export const decodeAcceptedPins = (
  value: unknown,
): Result.Result<ReadonlyArray<AcceptedPin>, string> =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: (): EntriesFound => Result.succeed(Arr.empty()),
    onSome: entriesOf,
  })

/** The entries of a present `acceptedPins`, refused as the module says. */
const entriesOf = (value: unknown): EntriesFound =>
  Result.flatMap(
    Result.mapError(
      decodeList(value),
      () => `${acceptedPath}: expected an array`,
    ),
    (entries) => Arr.reduce(entries, noEntries(), entryAdded),
  )

/** No entry decoded yet. */
const noEntries = (): EntriesFound => Result.succeed(Arr.empty())

/** The entries so far with the entry at `index` decoded and added. */
const entryAdded = (
  found: EntriesFound,
  value: unknown,
  index: number,
): EntriesFound => {
  const path = indexedPath(acceptedPath, index)
  return Result.flatMap(found, (entries) =>
    Result.flatMap(entryAt(path, value), (added) =>
      uniquelyAdded(path, entries, added),
    ),
  )
}

/**
 * `added` after `entries`, refused when an entry with its version and its
 * model is already there, an absent model counting as the verified one
 * (dogfood-31 ruling 2): one version may be accepted with several models.
 * The reason names the version, and the model when it is not the
 * verified one.
 */
const uniquelyAdded = (
  path: string,
  entries: ReadonlyArray<AcceptedPin>,
  added: AcceptedPin,
): EntriesFound => {
  const model = entryModel(added, defaultCodexModel)
  const samePair = (entry: AcceptedPin) =>
    entry.version === added.version &&
    entryModel(entry, defaultCodexModel) === model
  const withModel = Option.match(Option.fromUndefinedOr(added.model), {
    onNone: () => String.empty,
    onSome: (named) => ` with model "${named}"`,
  })
  return Bool.match(Arr.some(entries, samePair), {
    onTrue: (): EntriesFound =>
      Result.fail(`${path}.version: duplicate "${added.version}"${withModel}`),
    onFalse: () => Result.succeed(Arr.append(entries, added)),
  })
}

/**
 * One entry: exactly the three keys and an optional `model`, each decoded
 * in their order; the model is kept only when the entry names one.
 */
const entryAt = (
  path: string,
  value: unknown,
): Result.Result<AcceptedPin, string> =>
  Result.flatMap(completeFields(path, value), (fields) =>
    Result.map(
      Result.all({
        client: clientAt(path, fields),
        version: Result.mapError(
          decodeVersion(Option.getOrUndefined(Record.get(fields, "version"))),
          () => `${path}.version: ${versionExpected}`,
        ),
        note: Result.mapError(
          decodeNote(Option.getOrUndefined(Record.get(fields, "note"))),
          (issue) => `${path}.note: ${issue.message}`,
        ),
        model: Result.transposeOption(
          Option.map(Record.get(fields, modelKey), (model) =>
            modelAt(`${path}.${modelKey}`, model),
          ),
        ),
      }),
      withOptionalModel,
    ),
  )

/** The entry with `model` set only when one was named. */
const withOptionalModel = ({
  model,
  ...entry
}: Omit<AcceptedPin, "model"> & {
  readonly model: Option.Option<string>
}): AcceptedPin =>
  Option.match(model, {
    onNone: () => entry,
    onSome: (named) => ({ ...entry, model: named }),
  })

/**
 * The entry's fields when it is an object with no unknown key and no
 * missing one; otherwise the reason naming the first such key.
 */
const completeFields = (
  path: string,
  value: unknown,
): Result.Result<Fields, string> =>
  Result.flatMap(knownFields(path, value, allowedKeys), (fields) =>
    Option.match(
      Arr.findFirst(entryKeys, (key) => !Record.has(fields, key)),
      {
        onNone: () => Result.succeed(fields),
        onSome: (key) => Result.fail(`${path}: missing key ${key}`),
      },
    ),
  )

/** The entry's client: Codex, the one client with a verified version. */
const clientAt = (
  path: string,
  fields: Fields,
): Result.Result<typeof Clients.Codex, string> =>
  Result.fromOption(
    Option.filter(Record.get(fields, "client"), isCodex),
    () => `${path}.client: expected "${Clients.Codex}"`,
  )

/** Whether `value` is Codex's name. */
const isCodex = (value: unknown): value is typeof Clients.Codex =>
  Predicate.isString(value) && value === Clients.Codex
