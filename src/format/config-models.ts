// The configuration's optional `models` (dogfood-31 ruling 1): `{ "codex":
// "<model>" }`, the model every Codex launch runs. Absent, or `{}`, it is
// the verified model, so a configuration written before dogfood-31 reads
// as before. Decoded as strictly as the rest of the file: a `models` that
// is not an object, a key other than `codex`, or a model that breaks
// Domain's `CodexModel` rule refuses the whole file, the reason naming the
// field. Not part of the target binding. Apart from tarlatan-config.ts so
// that module stays within its length.
import { Option, Record, Result, Schema, String } from "effect"
import { Clients } from "../domain/clients.ts"
import {
  type ClientModels,
  CodexModel,
  defaultClientModels,
} from "../domain/codex-model.ts"
import { knownFields } from "./config-fields.ts"

/** What the configuration's `models` gives the decoded configuration. */
export interface ConfigModels {
  /**
   * The model each Codex launch runs; the verified model when the key or
   * its `codex` is absent (dogfood-31 ruling 1). Not part of the target
   * binding.
   */
  readonly models: ClientModels
}

/** The path the reasons name the block by. */
const modelsPath = "models"

/** The keys the block may hold. */
const modelKeys: ReadonlyArray<string> = [Clients.Codex]

/** Decodes a model name. */
const decodeModel = Schema.decodeUnknownResult(CodexModel)

/**
 * What a model must be, as the reasons say it (dogfood-31 ruling 1);
 * shared with an `acceptedPins` entry's `model`.
 */
export const modelExpected = String.ReducerConcat.combineAll([
  'expected 1 to 100 ASCII letters, digits, ".", "-" or "_", ',
  "starting with a letter or digit",
])

/**
 * Decodes the configuration's `models` value, `undefined` when the key is
 * absent, into the models, the verified model where none is named. Fails
 * with the reason: `models: expected an object`, `models: unknown key
 * <key>` or `models.codex: <what a model must be>`.
 */
export const decodeModels = (
  value: unknown,
): Result.Result<ClientModels, string> =>
  Option.match(Option.fromUndefinedOr(value), {
    onNone: () => Result.succeed(defaultClientModels),
    onSome: modelsOf,
  })

/**
 * The model at `path` as an entry or a block names it: `value` when it
 * meets Domain's rule, else `<path>: <what a model must be>`.
 */
export const modelAt = (
  path: string,
  value: unknown,
): Result.Result<string, string> =>
  Result.mapError(decodeModel(value), () => `${path}: ${modelExpected}`)

/** The models of a present `models` block, refused as the module says. */
const modelsOf = (value: unknown): Result.Result<ClientModels, string> =>
  Result.flatMap(knownFields(modelsPath, value, modelKeys), (fields) =>
    Option.match(Record.get(fields, Clients.Codex), {
      onNone: () => Result.succeed(defaultClientModels),
      onSome: (model) =>
        Result.map(
          modelAt(`${modelsPath}.${Clients.Codex}`, model),
          codexModels,
        ),
    }),
  )

/** The models with Codex's set to `model`. */
const codexModels = (model: string): ClientModels => ({
  [Clients.Codex]: model,
})
