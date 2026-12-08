// The commands of `tl check` (dogfood-26 rulings 3, 6 and 7), apart from
// cli-commands.ts, which re-exports them: they carry the owner's words as
// given and decide nothing.
import { Schema } from "effect"
import { ChangeNote } from "../domain/change-events.ts"

const runCheckCommandClass = Schema.TaggedClass<RunCheckCommand>()
/**
 * `check [--again] [--follow]`: whether `--again` lets a completed check
 * of the same tree run again, and whether `--follow` shows each command's
 * output on stderr as it arrives.
 */
export class RunCheckCommand extends runCheckCommandClass("RunCheckCommand", {
  again: Schema.Boolean,
  follow: Schema.Boolean,
}) {}

const waiveCheckCommandClass = Schema.TaggedClass<WaiveCheckCommand>()
/**
 * `check waive --note <reason>`: the note, decoded as a change's note and
 * kept as given.
 */
export class WaiveCheckCommand extends waiveCheckCommandClass(
  "WaiveCheckCommand",
  { note: ChangeNote },
) {}
