// A test command's optional `passAs` (dogfood-36 ruling 1; design
// 2026-12-10-go-package-tests-design.md): how `tl-test` passes the checked
// files to the runner. The configuration writes `"files"`, the default and
// 0.3.5's behavior, or `"package"`; these outside tokens live here, the
// one decoder that reads them, and map to Domain's `TestArgumentForms`.
// Any other value, or one that is not a string, refuses the configuration
// naming `testCommands[i].passAs` and the value, before the entry's shape
// is decoded, so the reason names the field rather than the decoder's
// path.
import { Formatter, Option, Predicate, Record, Schema, String } from "effect"
import { constant } from "effect/Function"
import {
  TestArgumentForms,
  type TestArgumentForm,
} from "../domain/test-runs.ts"

/** The tokens the configuration writes for `passAs`. */
export const PassAsToken = Schema.Enum({ Files: "files", Package: "package" })

/** Named members of {@link PassAsToken}. */
const passAsTokens = PassAsToken.enums
/** One of the tokens the configuration may write for `passAs`. */
export type PassAsToken = typeof PassAsToken.Type

/** Domain's form for each token. */
const formOfToken: Record.ReadonlyRecord<PassAsToken, TestArgumentForm> = {
  [passAsTokens.Files]: TestArgumentForms.Files,
  [passAsTokens.Package]: TestArgumentForms.Package,
}

/** What the reason says a value must be. */
const expectedWords = String.ReducerConcat.combineAll([
  `expected ${Formatter.formatJson(passAsTokens.Files)} or `,
  Formatter.formatJson(passAsTokens.Package),
])

/**
 * Why the written entry at `index` has a `passAs` that is not one of the
 * tokens, such as `"dir"`, `""`, a number or `null`, naming the field and
 * the value; none when the key is absent or holds a token.
 */
export const passAsRefusal = (
  entry: unknown,
  index: number,
): Option.Option<string> =>
  Option.map(
    Option.filter(writtenPassAs(entry), Predicate.not(Schema.is(PassAsToken))),
    (value) =>
      String.ReducerConcat.combineAll([
        `testCommands[${globalThis.String(index)}].passAs: ${expectedWords}, `,
        `got ${Formatter.formatJson(value)}`,
      ]),
  )

/**
 * Domain's form for a written `passAs`: the files form when the key is
 * absent (F12: the decoder fills the default), else the token's form.
 */
export const passAsForm = (token: PassAsToken | undefined): TestArgumentForm =>
  Option.match(Option.fromNullishOr(token), {
    onNone: constant(TestArgumentForms.Files),
    onSome: (written) => formOfToken[written],
  })

/** The entry's `passAs` as written; none when the key is absent. */
const writtenPassAs = (entry: unknown): Option.Option<unknown> =>
  Option.map(
    Option.liftPredicate(entry, Predicate.hasProperty("passAs")),
    (written) => written.passAs,
  )
