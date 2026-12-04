// Decoder for a boolean setting as `git config --type=bool --get <key>`
// prints it (git-config(1), "--type=bool": git canonicalizes every
// spelling it accepts to `true` or `false`, followed by a newline). The
// restore reads `core.ignorecase` with it (dogfood-8, owner ruling R1 on
// review F1). The decoder is strict: anything other than those two lines
// is undecodable.
import { Result, Schema } from "effect"

const configBoolUndecodableClass = Schema.TaggedError<ConfigBoolUndecodable>()
/** Output that is not one canonical boolean line, with the reason. */
export class ConfigBoolUndecodable extends configBoolUndecodableClass(
  "ConfigBoolUndecodable",
  {
    reason: Schema.String,
  },
) {}

/** What git prints for a true setting. */
const trueLine = "true\n"

/** What git prints for a false setting. */
const falseLine = "false\n"

/**
 * Decodes `git config --type=bool --get`'s stdout: `true\n` is true and
 * `false\n` is false. Any other output fails with
 * {@link ConfigBoolUndecodable}.
 */
export const decodeConfigBool = (
  output: string,
): Result.Result<boolean, ConfigBoolUndecodable> =>
  output === trueLine
    ? Result.succeed(true)
    : output === falseLine
      ? Result.succeed(false)
      : Result.fail(
          new ConfigBoolUndecodable({
            reason: "the output is neither true nor false on one line",
          }),
        )
