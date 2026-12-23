// The line `tl-test` prints before a `no-pattern-match` refusal's result
// line (dogfood-32 ruling 3, GitHub #8): the selected command's patterns,
// so an agent that passed a path of another form sees the form the
// command takes. The launch file is unchanged, so the configured example
// is not known here. Every other refusal prints as before.
import { Array as Arr, Option, String } from "effect"
import {
  type TestCommandSpec,
  TestRefusalReasons,
  type TestRefused,
} from "../domain/test-runs.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { lead } from "./test-verdict-text.ts"

/**
 * The hint for `refused` of the command `name` among `specs`: for
 * `no-pattern-match`, one line naming every pattern of that command, in
 * its order, each as configured, escaped only to stay one line; none for
 * any other reason, or when no command has the name.
 */
export const refusalHint = (
  specs: ReadonlyArray<TestCommandSpec>,
  name: string,
  refused: TestRefused,
): Option.Option<string> =>
  Option.map(
    Option.flatMap(Option.liftPredicate(refused, isNoPatternMatch), () =>
      Arr.findFirst(specs, named(name)),
    ),
    patternsLine,
  )

/** Whether a command is named `name`. */
const named = (name: string) => (spec: TestCommandSpec) => spec.name === name

/** Whether a refusal is `no-pattern-match`. */
const isNoPatternMatch = (refused: TestRefused): boolean =>
  refused.reason === TestRefusalReasons.NoPatternMatch

/**
 * The line naming a command's patterns, each as configured: printable
 * text, non-ASCII included, as it is; a character that would break the
 * line or reorder it as `\u{...}`, and a backslash doubled, as Domain's
 * `reversiblyPrintable` writes them, so two patterns never print alike
 * (F2 of review mxg5wfhv-semdxg).
 */
const patternsLine = (spec: TestCommandSpec): string =>
  String.ReducerConcat.combineAll([
    `${lead(Option.some(spec.name))} a file must be a path in the worktree `,
    `matching one of: ${printedPatterns(spec)}`,
  ])

/** A command's patterns, each printed as {@link patternsLine} says. */
const printedPatterns = (spec: TestCommandSpec): string =>
  Arr.join(Arr.map(spec.files, reversiblyPrintable), ", ")
