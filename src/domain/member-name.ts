// The name of a tagged union's member that a value belongs to, for text
// and JSON that show a state, a refusal or an outcome by name
// (dogfood-14). It is read through each member's schema and identifier,
// never through the value's tag field.
import { Array as Arr, Option, Schema, String } from "effect"

/**
 * The identifier of the first of `members` whose schema accepts `value`.
 * A tagged class's identifier is its tag unless the class names another,
 * which none of tarlatan's do. Empty when no member accepts `value`, which
 * a value of the union's own type never is.
 */
export const memberName = (
  members: ReadonlyArray<Schema.Top & { readonly identifier: string }>,
  value: unknown,
): string =>
  Option.getOrElse(
    Option.map(
      Arr.findFirst(members, (member) => Schema.is(member)(value)),
      (member) => member.identifier,
    ),
    () => String.empty,
  )
