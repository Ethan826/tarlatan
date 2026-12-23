// The lint fixtures' must-fail table for the string-concatenation rule
// (dogfood-49d test fact 1). `src/runtime/concat.ts` joins with `+` or `+=`
// one case per line, each with only the operand its name gives string-like:
// a string on the left only, on the right only, two literals, a template
// literal, a string enum member, a union and an intersection holding a
// string, a type parameter constrained to a string, two strings, and `+=`
// on a string. `concatReports` is every report the rule may make in the
// fixtures, each an error (severity 2, stated) on its own line, and
// fixtures.test.ts compares them exactly, so a rule that reads one side, or
// misses a type, fails. `restrict-plus-operands` reports the joins of a
// string with a number too. `src/runtime/concat-ok.ts` is the clean control.
import { type Expected } from "./fixture-expectations.ts"

/** The rule's id. */
export const concatRuleId = "rigor/no-string-concatenation"

/** The rule's message. */
const concatMessage =
  "Join strings with String.ReducerConcat.combineAll([...]), or a " +
  "template literal with text and string expressions."

/** The rule's report on `line`. */
const concat = (line: number): Expected => ({
  ruleId: concatRuleId,
  severity: 2,
  line,
  message: concatMessage,
})

/** `restrict-plus-operands`' report of a string joined with a number. */
const mixed = (line: number): Expected => ({
  ruleId: "@typescript-eslint/restrict-plus-operands",
  severity: 2,
  line,
})

/** The fixture of the cases. */
const fixture = "src/runtime/concat.ts"

/** The lines of the cases, in the fixture's order. */
const joinLines = [6, 7, 8, 9, 10, 11, 13, 14, 15, 17]

/** The lines that join a string with a number. */
const mixedLines = [6, 7, 9, 10, 11, 14, 17]

/** Every report the rule makes in the lint fixtures, by file. */
export const concatReports: Record<string, ReadonlyArray<Expected>> = {
  [fixture]: joinLines.map(concat),
}

/** The fixture's expected reports for the must-fail manifest. */
export const mustFailConcat: Record<string, ReadonlyArray<Expected>> = {
  [fixture]: [...joinLines.map(concat), ...mixedLines.map(mixed)],
}
