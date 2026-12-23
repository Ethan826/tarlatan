// The parser of `session open --tranche <id> --task <path>
// [--implementer <c>] [--corrector <c>] [--reviewer <c>]
// [--first-reviewer <c>] [--between-reviewer <c>] [--gate-reviewer <c>]
// [--between-scope <s>]` (client selection design, "Session"; dogfood-24
// owner rulings 4 and 19), apart from cli-step-arguments.ts so each command
// module stays short. Each flag at most once, in any order; a client
// decodes as Domain's client, in an editing role too since Codex has an
// editing profile (Codex editing design, "Lifting the refusal"), and a
// scope as a review scope. `--reviewer` with any of the three reviewer
// flags and a flag followed by a flag-shaped word are usage errors. How
// the flags resolve over the configuration is Features' to decide.
import { Array as Arr, Record, Result, String } from "effect"
import { Client } from "../domain/clients.ts"
import { TrancheId } from "../domain/ids.ts"
import { ReviewScope } from "../domain/review-scope.ts"
import { SessionOpen } from "../domain/session.ts"
import { type CliCommand, OpenSession } from "./cli-commands.ts"
import {
  decoded,
  failed,
  type Flags,
  required,
  UsageError,
} from "./cli-flags.ts"
import { optionalValue, strictFlagsOf } from "./cli-flag-values.ts"

/** The flags that name the reviewers one by one, beside `--reviewer`. */
const reviewerFlags = [
  "--first-reviewer",
  "--between-reviewer",
  "--gate-reviewer",
]

/** Every flag `session open` takes; each takes a value. */
const openValued = [
  "--tranche",
  "--task",
  "--implementer",
  "--corrector",
  "--reviewer",
  ...reviewerFlags,
  "--between-scope",
]

/** `session open`'s words after the command, read as its command. */
export const sessionOpenOf = (
  rest: ReadonlyArray<string>,
): Result.Result<CliCommand, UsageError> =>
  Result.flatMap(
    strictFlagsOf(rest, { valued: openValued, switches: Arr.empty() }),
    openOf,
  )

/** `session open`: `--tranche` and `--task` required, the policy optional. */
const openOf = (flags: Flags): Result.Result<CliCommand, UsageError> =>
  Result.map(
    Result.all({
      tranche: Result.flatMap(required(flags, "--tranche"), (tranche) =>
        decoded(TrancheId, tranche),
      ),
      taskFile: required(flags, "--task"),
      command: policyFlagsOf(flags),
    }),
    (given) => new OpenSession(given),
  )

/**
 * The policy flags as the Domain command (dogfood-24 owner ruling 4);
 * `--reviewer` with any of the three reviewer flags is refused.
 */
const policyFlagsOf = (flags: Flags): Result.Result<SessionOpen, UsageError> =>
  reviewerConflict(flags)
    ? failed(
        String.ReducerConcat.combineAll([
          "--reviewer goes with none of --first-reviewer, --between-reviewer ",
          "and --gate-reviewer",
        ]),
      )
    : Result.map(
        Result.all({
          implementer: optionalValue(flags, "--implementer", Client),
          corrector: optionalValue(flags, "--corrector", Client),
          reviewer: optionalValue(flags, "--reviewer", Client),
          firstReviewer: optionalValue(flags, "--first-reviewer", Client),
          betweenReviewer: optionalValue(flags, "--between-reviewer", Client),
          gateReviewer: optionalValue(flags, "--gate-reviewer", Client),
          betweenScope: optionalValue(flags, "--between-scope", ReviewScope),
        }),
        (given) => new SessionOpen(given),
      )

/** Whether `--reviewer` was given with any of the three reviewer flags. */
const reviewerConflict = (flags: Flags): boolean =>
  Record.has(flags.values, "--reviewer") &&
  Arr.some(reviewerFlags, (flag) => Record.has(flags.values, flag))
