// Decoder for a string setting as `git config --get <key>` prints it
// (git-config(1)): the value on one line, followed by a newline. The
// decoder is strict: output that is not exactly one non-empty
// newline-terminated line is undecodable.
import { Array as Arr, Option, Result, Schema, String } from "effect"

const configValueUndecodableClass = Schema.TaggedError<ConfigValueUndecodable>()
/** Output that is not one value on one line, with the reason. */
export class ConfigValueUndecodable extends configValueUndecodableClass(
  "ConfigValueUndecodable",
  {
    reason: Schema.String,
  },
) {}

/** The byte that ends the value's line. */
const lineEnd = "\n"

/** The number of lines a single value prints. */
const oneLine = 1

/**
 * Decodes `git config --get`'s stdout into the value: `reftable\n` is
 * `reftable`. Never use it to learn which ref storage git uses: merged
 * config can disagree with git there (review 3 F3 re-review). Empty output, a
 * missing final newline, more than one line, or an empty value fails with
 * {@link ConfigValueUndecodable}.
 */
export const decodeConfigValue = (
  output: string,
): Result.Result<string, ConfigValueUndecodable> => {
  const lines = Arr.dropRight(String.split(output, lineEnd), 1)
  return String.endsWith(lineEnd)(output) && Arr.length(lines) === oneLine
    ? Option.match(Option.filter(Arr.head(lines), String.isNonEmpty), {
        onNone: undecodable,
        onSome: (value) => Result.succeed(value),
      })
    : undecodable()
}

/** The failure for output of any other shape. */
const undecodable = () =>
  Result.fail(
    new ConfigValueUndecodable({
      reason: "the output is not one non-empty value on one line",
    }),
  )
