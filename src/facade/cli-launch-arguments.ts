// The parsers of the step launches: `implement`, `review` and `correct`,
// each with `--follow` in any position (dogfood-19 owner ruling 2). They
// stand apart from the session's other commands so each command module
// stays short; `task review` takes `--follow` in cli-task-arguments.ts.
import { Array as Arr, Result } from "effect"
import { RunCorrect, RunImplement, RunReview } from "./cli-commands.ts"
import {
  type CommandParser,
  type Flags,
  flagsOf,
  followFlag,
  required,
} from "./cli-flags.ts"

/**
 * The switches `review` and `correct` take: `--waive`, `--attest` and
 * `--follow`.
 */
const attestedSwitches = ["--waive", "--attest", followFlag]

/**
 * The parsers of `implement`, `review` and `correct`, each taking
 * `--follow` in any position, at most once.
 */
export const stepParsers: ReadonlyArray<CommandParser> = [
  [
    ["implement"],
    (rest) =>
      Result.map(
        flagsOf(rest, { valued: [], switches: ["--waive", followFlag] }),
        implementOf,
      ),
  ],
  [
    ["review"],
    (rest) =>
      Result.map(
        flagsOf(rest, { valued: [], switches: attestedSwitches }),
        reviewOf,
      ),
  ],
  [
    ["correct"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--findings"], switches: attestedSwitches }),
        correctOf,
      ),
  ],
]

/** `implement`: `--waive` and `--follow`, each optional. */
const implementOf = (flags: Flags) =>
  new RunImplement({
    waive: Arr.contains(flags.switches, "--waive"),
    follow: Arr.contains(flags.switches, followFlag),
  })

/** `review`: `--waive`, `--attest` and `--follow`, each optional. */
const reviewOf = (flags: Flags) =>
  new RunReview({
    waive: Arr.contains(flags.switches, "--waive"),
    attest: Arr.contains(flags.switches, "--attest"),
    follow: Arr.contains(flags.switches, followFlag),
  })

/**
 * `correct`: `--findings` is required; `--waive`, `--attest` and `--follow`
 * are optional.
 */
const correctOf = (flags: Flags) =>
  Result.map(
    required(flags, "--findings"),
    (findingsFile) =>
      new RunCorrect({
        findingsFile,
        waive: Arr.contains(flags.switches, "--waive"),
        attest: Arr.contains(flags.switches, "--attest"),
        follow: Arr.contains(flags.switches, followFlag),
      }),
  )
