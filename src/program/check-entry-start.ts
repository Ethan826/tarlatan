// The holder's start of a check entry, recorded (dogfood-26 ruling 5): the
// callback `runTestGroup` calls once the holder has spawned appends
// `CheckCommandStarted` with the holder's pid and its start from one UTC
// listing. The holder is sent its command only after this append succeeds,
// so a check whose `tl` dies is seen running while that group lives, and
// no command runs whose group the log does not name. A failed append fails
// the entry at once: the holder's group is killed with nothing sent.
import { Effect, Option } from "effect"
import { CheckCommandStarted } from "../domain/check-events.ts"
import { UtcZone } from "../domain/launcher.ts"
import type { PlannedEntry } from "../features/check-plan.ts"
import { utcStartOf } from "../format/utc-start.ts"
import type { CheckAppend } from "./check-append.ts"
import type { AppendFailure, CheckContext } from "./check-context.ts"
import type { EntryPlace } from "./check-entry-record.ts"

/**
 * The holder's callback: `CheckCommandStarted` with the holder's pid and
 * its start from one UTC listing, absent when that listing gives none,
 * appended through `append`. Fails as the append fails.
 */
export const holderStarted =
  (
    context: CheckContext,
    place: EntryPlace,
    entry: PlannedEntry,
    append: CheckAppend,
  ) =>
  (holderPid: number): Effect.Effect<void, AppendFailure> =>
    Effect.gen(function* () {
      const listing = yield* Effect.option(
        context.capabilities.readProcesses(new UtcZone()),
      )
      yield* append([
        new CheckCommandStarted({
          opId: place.intended.opId,
          index: entry.index,
          holderPid,
          holderStart: Option.flatMap(listing, (text) =>
            utcStartOf(text, holderPid),
          ),
        }),
      ])
    })
