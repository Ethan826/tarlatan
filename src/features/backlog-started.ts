// Which tranches the log shows as started: the implement intents of the
// pre-approved backlog and whether another tranche is still running.
import { Array as Arr, Option, Schema } from "effect"
import { Intended, TrancheEnded, Unwound } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { TrancheId } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"

/** An implement step's Intended, if `event` is one. */
export const implementIntent = (
  event: ProjectEvent,
): Option.Option<Intended> =>
  Schema.is(Intended)(event) && event.step.role === Roles.Implementer
    ? Option.some(event)
    : Option.none()

/**
 * Whether a tranche other than `passed` has started and not ended or unwound.
 */
export const anotherStarted = (
  events: ReadonlyArray<ProjectEvent>,
  passed: TrancheId,
) =>
  Arr.some(events, (event, index) =>
    Option.exists(
      implementIntent(event),
      (intent) =>
        intent.tranche !== passed &&
        !Arr.some(
          Arr.drop(events, index + 1),
          (later) =>
            (Schema.is(TrancheEnded)(later) &&
              later.tranche === intent.tranche) ||
            (Schema.is(Unwound)(later) &&
              Arr.contains(later.tranches, intent.tranche)),
        ),
    ),
  )
