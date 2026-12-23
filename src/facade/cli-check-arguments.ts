// The parsers of `tl check [--again] [--follow]` and `tl check waive --note
// <reason>` (dogfood-26 rulings 3, 6 and 7). Each flag at most once and in
// any position; any other word, a missing or repeated `--note`, or a note
// that `ChangeNote` refuses (empty, all whitespace, over 500 code points, or
// holding a line break or a control character) is a usage error. `check
// waive` is matched before `check`, so `waive` is never read as a word of
// `check`.
import { Array as Arr, Result } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { RunCheckCommand, WaiveCheckCommand } from "./cli-check-commands.ts"
import {
  type CommandParser,
  type Flags,
  decodedFlag,
  flagsOf,
  followFlag,
  required,
} from "./cli-flags.ts"

/** The switch that lets a completed check of the tree run again. */
const againFlag = "--again"

/** The parsers of `check waive` and `check`, the longer first. */
export const checkParsers: ReadonlyArray<CommandParser> = [
  [
    ["check", "waive"],
    (rest) =>
      Result.flatMap(
        flagsOf(rest, { valued: ["--note"], switches: Arr.empty() }),
        waiveOf,
      ),
  ],
  [
    ["check"],
    (rest) =>
      Result.map(
        flagsOf(rest, {
          valued: Arr.empty(),
          switches: [againFlag, followFlag],
        }),
        runOf,
      ),
  ],
]

/** `check waive`: `--note`, required, decoded as a change's note. */
const waiveOf = (flags: Flags) =>
  Result.flatMap(required(flags, "--note"), (value) =>
    Result.map(decodedFlag("--note", ChangeNote, value), waiverOf),
  )

/** The waiver command with its decoded note. */
const waiverOf = (note: ChangeNote) => new WaiveCheckCommand({ note })

/** `check`: whether `--again` and `--follow` were given. */
const runOf = (flags: Flags) =>
  new RunCheckCommand({
    again: Arr.contains(flags.switches, againFlag),
    follow: Arr.contains(flags.switches, followFlag),
  })
