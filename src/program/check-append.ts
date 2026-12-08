// The appends of one check after its intent (dogfood-26 rulings 2 and 5):
// each starts at the position the last one left, which the check alone
// moves while it holds the project lock, so `CheckCommandStarted`, each
// `CheckCommandRecorded` and `CheckEnded` follow the intent in order.
import { Effect, Ref } from "effect"
import type {
  LogPosition,
  PositionMoved,
  ProjectLog,
  ProjectLogError,
} from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"

/** Appends one batch after the check's last; fails as the log fails. */
export type CheckAppend = (
  events: ReadonlyArray<ProjectEvent>,
) => Effect.Effect<void, PositionMoved | ProjectLogError>

/**
 * The appender of a check whose intent left the log at `position`: each
 * batch goes at the position the one before it left.
 */
export const appenderAt = (
  log: Pick<ProjectLog, "append">,
  position: LogPosition,
): Effect.Effect<CheckAppend> =>
  Effect.map(Ref.make(position), (last) => appendAfter(log, last))

/** One batch appended at `last`, which then moves past it. */
const appendAfter =
  (log: Pick<ProjectLog, "append">, last: Ref.Ref<LogPosition>): CheckAppend =>
  (events) =>
    Effect.flatMap(Ref.get(last), (at) =>
      Effect.flatMap(log.append(at, events), (next) => Ref.set(last, next)),
    )
