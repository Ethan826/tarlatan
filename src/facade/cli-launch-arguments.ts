// The parsers of the step launches: `implement`, `review` and `correct`,
// each with `--follow` in any position (dogfood-19 owner ruling 2). They
// stand apart from the session's other commands so each command module
// stays short; `task review` takes `--follow` in cli-task-arguments.ts, and
// `review`'s flags are read in cli-review-arguments.ts. `implement` and
// `correct` take `--client` and `--reason` (dogfood-24 owner ruling 7): the
// client decodes as Domain's client, so an unknown one is a usage error and
// `codex` reaches the rules, which refuse it; the reason as a `ChangeNote`;
// a flag followed by a flag-shaped word lacks its value (owner ruling 19).
import { Array as Arr, Result } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { Client } from "../domain/clients.ts"
import { Correct, Implement } from "../domain/session.ts"
import { RunCorrect, RunImplement } from "./cli-commands.ts"
import { reviewOf } from "./cli-review-arguments.ts"
import {
  type CommandParser,
  type Flags,
  followFlag,
  required,
  type UsageError,
} from "./cli-flags.ts"
import { optionalValue, strictFlagsOf } from "./cli-flag-values.ts"

/**
 * The switches `review` and `correct` take: `--waive`, `--attest` and
 * `--follow`.
 */
const attestedSwitches = ["--waive", "--attest", followFlag]

/** The client flags `implement` and `correct` take with a value. */
const clientValued = ["--client", "--reason"]

/**
 * The parsers of `implement`, `review` and `correct`, each taking
 * `--follow` in any position, at most once.
 */
export const stepParsers: ReadonlyArray<CommandParser> = [
  [
    ["implement"],
    (rest) =>
      Result.flatMap(
        strictFlagsOf(rest, {
          valued: clientValued,
          switches: ["--waive", followFlag],
        }),
        implementOf,
      ),
  ],
  [["review"], reviewOf],
  [
    ["correct"],
    (rest) =>
      Result.flatMap(
        strictFlagsOf(rest, {
          valued: ["--findings", ...clientValued],
          switches: attestedSwitches,
        }),
        correctOf,
      ),
  ],
]

/** `--client` and `--reason` as given, each none when absent. */
const clientFlagsOf = (flags: Flags) =>
  Result.all({
    client: optionalValue(flags, "--client", Client),
    reason: optionalValue(flags, "--reason", ChangeNote),
  })

/**
 * `implement`: `--client`, `--reason`, `--waive` and `--follow`, each
 * optional.
 */
const implementOf = (flags: Flags): Result.Result<RunImplement, UsageError> =>
  Result.map(
    clientFlagsOf(flags),
    (given) =>
      new RunImplement({
        waive: Arr.contains(flags.switches, "--waive"),
        follow: Arr.contains(flags.switches, followFlag),
        command: new Implement(given),
      }),
  )

/**
 * `correct`: `--findings` is required; `--client`, `--reason`, `--waive`,
 * `--attest` and `--follow` are optional.
 */
const correctOf = (flags: Flags): Result.Result<RunCorrect, UsageError> =>
  Result.flatMap(required(flags, "--findings"), (findingsFile) =>
    Result.map(
      clientFlagsOf(flags),
      (given) =>
        new RunCorrect({
          findingsFile,
          waive: Arr.contains(flags.switches, "--waive"),
          attest: Arr.contains(flags.switches, "--attest"),
          follow: Arr.contains(flags.switches, followFlag),
          command: new Correct(given),
        }),
    ),
  )
