// The command `tl change` is read as (dogfood-22 owner ruling 9; dogfood-56
// ruling 6). Apart from cli-commands.ts, which re-exports it, so that module
// stays within its length (dogfood-56 ruling 17).
import { Array as Arr, Effect, Option, Schema } from "effect"
import { ChangeAuthor, ChangeNote } from "../domain/change-events.ts"
import { SettledFinding } from "../domain/task-rulings.ts"

const recordChangeClass = Schema.TaggedClass<RecordChange>()

/**
 * `change --by owner|coordinator --note <reason> [--settles
 * <opId>:<findingId>]... [--evidence <text>]`: who made the edit and the
 * note, decoded, kept as given, and since dogfood-56 the findings the
 * change settles in the order given, none by default, with the one
 * evidence for all of them, given exactly when a finding is.
 */
export class RecordChange extends recordChangeClass("RecordChange", {
  by: ChangeAuthor,
  note: ChangeNote,
  settles: Schema.Array(SettledFinding).pipe(
    Schema.withConstructorDefault(Effect.succeed(Arr.empty())),
  ),
  evidence: Schema.Option(ChangeNote).pipe(
    Schema.withConstructorDefault(Effect.succeed(Option.none())),
  ),
}) {}
