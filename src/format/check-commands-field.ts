// The `checkCommands` field of the configuration file, apart from
// tarlatan-config.ts because it is a decoder of its own with its own
// refusal wording.
import { Array as Arr, Option, Predicate, Schema, String } from "effect"
import { checkCommandsRefusal } from "./check-command.ts"

/**
 * The kinds of JSON value that are not strings, each with how a reason names
 * it.
 */
const nonStringKinds: ReadonlyArray<
  readonly [Predicate.Predicate<unknown>, string]
> = [
  [Predicate.isNumber, "a number"],
  [Predicate.isBoolean, "a boolean"],
  [Predicate.isNull, "null"],
  [Arr.isArray, "a list"],
]

/**
 * Whether every entry is a string, refusing the first that is not with a
 * message that gives its index and kind (owner finding F2). It aborts, so
 * no later check runs.
 */
const allStrings = Schema.makeFilter(
  (entries: ReadonlyArray<unknown>) =>
    Option.match(Arr.findFirst(entries, nonStringReason), {
      onNone: () => true,
      onSome: (reason) => reason,
    }),
  undefined,
  true,
)

// The functions below stay above `CheckCommands`, which is built from them
// as the module loads.
/**
 * How a reason names a JSON value that is not a string: by its kind
 * alone, never by its contents, so the reason stays short and cannot fail
 * however large or deep the value is (second correction, finding F2). A
 * JSON value of no other kind is an object.
 */
const kindOf = (entry: unknown): string =>
  Option.getOrElse(
    Option.map(
      Arr.findFirst(nonStringKinds, ([isKind]) => isKind(entry)),
      ([, kind]) => kind,
    ),
    () => "an object",
  )

/** Why the entry at `index` is refused, when it is not a string. */
const nonStringReason = (
  entry: unknown,
  index: number,
): Option.Option<string> =>
  Predicate.isString(entry)
    ? Option.none()
    : Option.some(
        String.ReducerConcat.combineAll([
          `the check command at index ${globalThis.String(index)} `,
          `is ${kindOf(entry)}, not a string`,
        ]),
      )

/** Narrows a list that {@link allStrings} passed to a list of strings. */
const isStringList = (
  entries: ReadonlyArray<unknown>,
): entries is ReadonlyArray<string> => Arr.every(entries, Predicate.isString)

/**
 * The check commands as written: a list of strings, refused whole when
 * any entry is not a string or is refused (`checkCommandsRefusal`), with
 * a message that names the entry (owner ruling of 2026-11-24).
 */
export const CheckCommands = Schema.Array(Schema.Unknown)
  .check(allStrings)
  .pipe(Schema.refine(isStringList))
  .check(
    Schema.makeFilter((commands: ReadonlyArray<string>) =>
      Option.match(checkCommandsRefusal(commands), {
        onNone: () => true,
        onSome: (refusal) => refusal.reason,
      }),
    ),
  )
