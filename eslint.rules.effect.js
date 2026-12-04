// The no-restricted-syntax entries that ban throwing Schema calls and
// Effect runners, and the import ban on the same Schema functions.
import { message } from "./eslint.rules.message.js"

export const throwingSchema =
  "decode|decodeSync|decodeUnknownSync|encodeSync|encodeUnknownSync|" +
  "decodePromise|decodeUnknownPromise|encodePromise|encodeUnknownPromise|as" +
  "serts"

/** The Effect members that run an Effect, plus Effect.promise. */
const effectRunners = [
  "runSync",
  "runPromise",
  "runFork",
  "runSyncExit",
  "runPromiseExit",
  "promise",
]

/**
 * The effect bans, with the runners in `permitted` left out. Only the
 * two named entrypoint exceptions below pass a non-empty list.
 */
export const effectBansExcept = (permitted) => {
  const runners = effectRunners.filter((name) => !permitted.includes(name))
  return [
    message(
      `MemberExpression[object.name=/^(Schema|S)$/]` +
        `[property.name=/^(${throwingSchema})$/]`,
      "Schema.decode and the Sync, Promise and asserts forms throw or reject " +
        "or are v3 names; use decodeUnknownEffect / decodeUnknownResult / " +
        "decodeUnknownOption.",
    ),
    message(
      `MemberExpression[object.name='Effect']` +
        `[property.name=/^(${runners.join("|")})$/]`,
      "Core code builds Effects; running them belongs to Program or the " +
        "entrypoint. Use Effect.tryPromise, not Effect.promise.",
    ),
    message(
      "MemberExpression[object.name=/^(Option|Result)$/]" +
        "[property.name=/^getOrThrow/]",
      "getOrThrow throws; use match or getOrElse.",
    ),
  ]
}
export const effectBans = effectBansExcept([])

export const throwingImports = {
  name: "effect/Schema",
  importNames: throwingSchema.split("|"),
  message:
    "Throwing or v3 Schema functions are banned; see the Schema.decode rule.",
}
