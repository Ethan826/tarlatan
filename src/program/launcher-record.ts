// The launcher record of a launch or a task review (dogfood-21 owner
// rulings 3 and 4): the pid of the `tl` process running it and that
// process's start, read from exactly one UTC listing taken before the
// append that records the intent. A listing that fails, does not decode,
// does not list the pid, or lists a start that does not decode records the
// event without a start, and never fails the launch; `tl await` then
// refuses to wait on it without `--timeout`.
import { Effect, Option } from "effect"
import type { OpId } from "../domain/ids.ts"
import { LauncherRecorded, UtcZone } from "../domain/launcher.ts"
import { utcStartOf } from "../format/utc-start.ts"
import type { ProcessCapabilities } from "./session-context.ts"

/**
 * The `LauncherRecorded` of operation `opId`: the own pid, and its start
 * from one UTC listing, absent when that listing gives none (see the
 * module comment). Never fails.
 */
export const launcherRecord = (reads: ProcessCapabilities, opId: OpId) =>
  Effect.gen(function* () {
    const pid = yield* reads.ownProcessId
    const listing = yield* Effect.option(reads.readProcesses(new UtcZone()))
    return new LauncherRecorded({
      opId,
      pid,
      startedAt: Option.flatMap(listing, (text) => utcStartOf(text, pid)),
    })
  })
