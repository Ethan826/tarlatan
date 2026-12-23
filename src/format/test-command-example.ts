// A test command's optional `example` (dogfood-32 ruling 1): one argument
// the briefs show beside the command's call. At decoding it must be a
// string that passes `tl-test`'s own check of a file argument for that
// command (Domain's `testFileRefusal`: not a flag, a plain path, a match
// of one of the command's own patterns); otherwise the configuration is
// refused naming `testCommands[i].example` and the reason. What this
// proves is only that `tl-test` would accept the text: not that the file
// exists, is a regular file in the worktree, or selects any test, which
// `tl-test` and the runner decide at the run.
import { Formatter, Option, Predicate, String } from "effect"
import {
  compileTestPatterns,
  testFileRefusal,
} from "../domain/test-file-check.ts"
import type { TestRefused } from "../domain/test-runs.ts"

/** What an example's rule reads of its command. */
export interface ExampleOf {
  readonly files: ReadonlyArray<string>
  readonly example?: string
}

/** Why an empty example is refused. */
const emptyWords = "must not be empty"

/**
 * Why the written entry at `index` has an `example` that is not a string,
 * such as a number or `null`, naming the field; none when the key is
 * absent or holds a string. Checked before the entry's shape, so the
 * reason names the field rather than the decoder's path.
 */
export const exampleTypeRefusal = (
  entry: unknown,
  index: number,
): Option.Option<string> =>
  Option.map(
    Option.filter(writtenExample(entry), Predicate.not(Predicate.isString)),
    (example) =>
      String.ReducerConcat.combineAll([
        `${fieldName(index)}: expected a string, `,
        `got ${Formatter.formatJson(example)}`,
      ]),
  )

/**
 * Why the example of the command at `index` is refused, naming the field:
 * it is empty, or `tl-test` would refuse it for this command, with the
 * refusal's reason (`leading-dash`, `not-plain-path` or
 * `no-pattern-match`). None when the command has no example or its
 * example passes. Only the command's own patterns are read.
 */
export const exampleRefusal = (
  command: ExampleOf,
  index: number,
): Option.Option<string> =>
  Option.flatMap(Option.fromNullishOr(command.example), (example) =>
    Option.map(exampleFlaw(command.files, example), namingField(index)),
  )

/**
 * `{ example }` when one is written; no key otherwise, so a command
 * configured without an example decodes as before.
 */
export const exampleField = (
  example: string | undefined,
): { readonly example?: string } =>
  Option.match(Option.fromNullishOr(example), {
    onNone: () => ({}),
    onSome: (written) => ({ example: written }),
  })

/** The field's name as the configuration writes it. */
const fieldName = (index: number): string =>
  `testCommands[${globalThis.String(index)}].example`

/** `why`, after the name of the field at `index`. */
const namingField =
  (index: number) =>
  (why: string): string =>
    `${fieldName(index)}: ${why}`

/** The entry's `example` as written; none when the key is absent. */
const writtenExample = (entry: unknown): Option.Option<unknown> =>
  Option.map(
    Option.liftPredicate(entry, Predicate.hasProperty("example")),
    (written) => written.example,
  )

/**
 * Why `example` is refused against the patterns `files`, if it is: empty
 * first, then `tl-test`'s own refusal.
 */
const exampleFlaw = (
  files: ReadonlyArray<string>,
  example: string,
): Option.Option<string> =>
  Option.orElse(
    Option.as(Option.liftPredicate(example, String.isEmpty), emptyWords),
    () =>
      Option.map(
        testFileRefusal(compileTestPatterns(files), example),
        refusalWords(example),
      ),
  )

/** The words for `tl-test`'s refusal of `example`. */
const refusalWords =
  (example: string) =>
  (refused: TestRefused): string =>
    String.ReducerConcat.combineAll([
      `tl-test would refuse ${Formatter.formatJson(example)} for this `,
      `command (${refused.reason}): an example must be a plain relative `,
      "path, not beginning with -, that matches one of the command's ",
      "patterns",
    ])
