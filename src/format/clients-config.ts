// The configuration's optional `clients` key (client selection design,
// "Configuration"; dogfood-24 owner rulings 3 and 18), in either form: the
// plain form `{ implementer?, corrector?, reviewer? }` or the review form
// `{ implementer?, corrector?, review?: { first?, between?, gate?,
// betweenScope? } }`. It decodes into the policy resolved over the default,
// each field it gives recorded as `configuration`. The file is strict: an
// unknown key at either level, `reviewer` with `review`, and Codex in an
// editing role are refused, each with a reason that names the path.
import { Array as Arr, Option, Predicate, Record, Result, Schema } from "effect"
import {
  EditingClient,
  noEditingProfileReason,
} from "../domain/client-policy.ts"
import { Client, Clients } from "../domain/clients.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  type PolicySettings,
  PolicySources,
  plainSettings,
  resolvedPolicy,
  type ReviewSettings,
  type SourcedPolicy,
} from "../domain/policy-sources.ts"
import { ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import { Roles } from "../domain/roles.ts"

/** A decoded JSON object's fields. */
type Fields = Record.ReadonlyRecord<string, unknown>

/** The key of the review form's schedule, beside the roles. */
const reviewKey = "review"

/** The path the reasons name the key by. */
const clientsPath = "clients"

/** The keys `clients` may hold: the three roles and the review form. */
const clientsKeys: ReadonlyArray<string> = [
  Roles.Implementer,
  Roles.Corrector,
  Roles.Reviewer,
  reviewKey,
]

/** The keys the review form's `review` may hold. */
const reviewKeys = ["first", "between", "gate", "betweenScope"] as const

/** What a client value must be, as the reasons say it. */
const clientExpected = `expected ${Arr.join(Record.values(Clients), " or ")}`

/** The scopes, as the reasons list them. */
const scopeWords = Arr.join(Record.values(ReviewScopes), " or ")

/** What a scope value must be, as the reasons say it. */
const scopeExpected = `expected ${scopeWords}`

/** Decodes a JSON object's fields. */
const decodeObject = Schema.decodeUnknownResult(
  Schema.Record(Schema.String, Schema.Unknown),
)

/**
 * Decodes the configuration's `clients` value, `undefined` when the key is
 * absent, into the policy resolved over the default with each field's
 * source (dogfood-24 owner rulings 3 and 18). Absent, the default policy,
 * every source `default`. In the plain form `reviewer: X` sets first,
 * between and gate to X and the between scope to whole, each from the
 * configuration. A key left out keeps the default. Fails with the reason:
 * `clients: reviewer and review are exclusive`, `clients: unknown key <k>`,
 * `clients.review: unknown key <k>`, `clients.<role>: Codex has no editing
 * profile yet; ...` for an editing role, or the path and what it expected.
 */
export const decodeClientsSetting = (
  value: unknown,
): Result.Result<SourcedPolicy, string> =>
  Predicate.isUndefined(value)
    ? Result.succeed(defaultSourcedPolicy)
    : Result.map(settingsOf(value), (settings) =>
        resolvedPolicy(
          defaultSourcedPolicy,
          settings,
          PolicySources.Configuration,
        ),
      )

/** The settings `clients` gives, refused as the module comment says. */
const settingsOf = (value: unknown): Result.Result<PolicySettings, string> =>
  Result.flatMap(knownFields(clientsPath, value, clientsKeys), (fields) =>
    Record.has(fields, Roles.Reviewer) && Record.has(fields, reviewKey)
      ? Result.fail(`${clientsPath}: reviewer and review are exclusive`)
      : Result.map(
          Result.all({
            implementer: editingAt(fields, Roles.Implementer),
            corrector: editingAt(fields, Roles.Corrector),
            review: reviewSettingsOf(fields),
          }),
          ({ implementer, corrector, review }) => ({
            ...review,
            implementer,
            corrector,
          }),
        ),
  )

/**
 * `value`'s fields at `path` when it is a JSON object holding only `keys`;
 * otherwise the reason, naming the first unknown key.
 */
const knownFields = (
  path: string,
  value: unknown,
  keys: ReadonlyArray<string>,
): Result.Result<Fields, string> =>
  Result.flatMap(objectAt(path, value), (fields) =>
    Option.match(
      Arr.findFirst(Record.keys(fields), (key) => !Arr.contains(keys, key)),
      {
        onNone: () => Result.succeed(fields),
        onSome: (key) => Result.fail(`${path}: unknown key ${key}`),
      },
    ),
  )

/** `value` as a JSON object's fields, or the reason at `path`. */
const objectAt = (
  path: string,
  value: unknown,
): Result.Result<Fields, string> =>
  Arr.isArray(value)
    ? Result.fail(`${path}: expected an object`)
    : Result.mapError(decodeObject(value), () => `${path}: expected an object`)

/**
 * An editing role's client at `key`: none when absent, Claude when given,
 * and refused for Codex with ruling 3's reason or for any other value.
 */
const editingAt = (
  fields: Fields,
  key: string,
): Result.Result<Option.Option<EditingClient>, string> =>
  Result.flatMap(valueAt(fields, key, Client, clientExpected), (client) =>
    Option.match(client, {
      onNone: () => Result.succeed(Option.none()),
      onSome: (given) =>
        Result.mapBoth(Schema.decodeUnknownResult(EditingClient)(given), {
          onFailure: () => `${clientsPath}.${key}: ${noEditingProfileReason}`,
          onSuccess: Option.some,
        }),
    }),
  )

/**
 * The review settings: the plain form's `reviewer`, the review form's
 * `review`, or none of either.
 */
const reviewSettingsOf = (
  fields: Fields,
): Result.Result<ReviewSettings, string> =>
  Option.match(Record.get(fields, reviewKey), {
    onSome: reviewFormOf,
    onNone: () =>
      Result.map(
        valueAt(fields, Roles.Reviewer, Client, clientExpected),
        plainFormOf,
      ),
  })

/** The plain form's settings: `reviewer` on every round, or none. */
const plainFormOf = (reviewer: Option.Option<Client>): ReviewSettings =>
  Option.match(reviewer, {
    onNone: () => noPolicySettings,
    onSome: (client) => plainSettings(client, Option.none()),
  })

/** The review form's settings, each key optional. */
const reviewFormOf = (
  value: unknown,
): Result.Result<ReviewSettings, string> => {
  const path = `${clientsPath}.${reviewKey}`
  return Result.flatMap(knownFields(path, value, reviewKeys), (fields) =>
    Result.all({
      first: valueAt(fields, "first", Client, clientExpected, path),
      between: valueAt(fields, "between", Client, clientExpected, path),
      gate: valueAt(fields, "gate", Client, clientExpected, path),
      betweenScope: valueAt(
        fields,
        "betweenScope",
        ReviewScope,
        scopeExpected,
        path,
      ),
    }),
  )
}

/**
 * The value at `key` decoded by `schema`: none when absent, or the reason
 * `<path>.<key>: <expected>` when it does not decode.
 */
const valueAt = <A>(
  fields: Fields,
  key: string,
  schema: Schema.Decoder<A>,
  expected: string,
  path: string = clientsPath,
): Result.Result<Option.Option<A>, string> =>
  Option.match(Record.get(fields, key), {
    onNone: () => Result.succeed(Option.none<A>()),
    onSome: (given) =>
      Result.mapBoth(Schema.decodeUnknownResult(schema)(given), {
        onFailure: () => `${path}.${key}: ${expected}`,
        onSuccess: Option.some,
      }),
  })
