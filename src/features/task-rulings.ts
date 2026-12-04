// What task rulings decide (dogfood-18 owner rulings 1, 2, 4 and 11;
// design "The commands"): the rulings of a task path, found with letter
// case folded as `reviewsOfPath` finds its reviews; the id the next one
// takes; which are in force; whether `--supersedes` may name a ruling; the
// settled ids a ruling records; the copies `session open` makes of the
// rulings in force; and the rulings as `task status` shows them. Pure;
// Program reads the log and passes its events in.
import { Array as Arr, Option, Order, Result, Schema, String } from "effect"
import { RulingAdded, TaskRulingAdded } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import { RulingId, TaskRulingId } from "../domain/ids.ts"
import { sameIgnoringCase } from "../domain/path-containment.ts"
import type { SessionId } from "../domain/session.ts"
import {
  type SettledFinding,
  TaskRulingShown,
  TaskRulingSupersededAlready,
  TaskRulingUnknown,
} from "../domain/task-rulings.ts"

/**
 * The order of task ruling ids by their number: a shorter id first, then
 * the same length compared as text, which for digits with no leading zero
 * is numeric order, so `T9` comes before `T10`.
 */
const byNumber: Order.Order<TaskRulingId> = Order.combine(
  Order.mapInput(Order.Number, (id: TaskRulingId) => String.length(id)),
  Order.mapInput(Order.String, (id: TaskRulingId): string => id),
)

/**
 * Every task ruling of `taskPath` in `events`, in log order, the paths
 * compared with letter case folded, as `reviewsOfPath` compares a task
 * review's (dogfood-18 owner ruling 1): one file named in two letter cases
 * on a case-insensitive volume has one count. Each ruling keeps the
 * spelling it was recorded with.
 */
export const taskRulingsOfPath = (
  events: ReadonlyArray<ProjectEvent>,
  taskPath: string,
): ReadonlyArray<TaskRulingAdded> =>
  Arr.filter(Arr.filter(events, Schema.is(TaskRulingAdded)), (ruling) =>
    sameIgnoringCase(ruling.taskPath, taskPath),
  )

/**
 * The id the path's next ruling takes: `T` and one more than the number of
 * `rulings` of the path, superseded ones included, so `T1` first and an id
 * is never reused.
 */
export const nextTaskRulingId = (
  rulings: ReadonlyArray<TaskRulingAdded>,
): TaskRulingId =>
  TaskRulingId.make(`T${globalThis.String(Arr.length(rulings) + 1)}`)

/** The ruling among `rulings` that superseded `rulingId`, if one did. */
export const supersederOf = (
  rulings: ReadonlyArray<TaskRulingAdded>,
  rulingId: TaskRulingId,
): Option.Option<TaskRulingId> =>
  Option.map(
    Arr.findFirst(rulings, (ruling) =>
      Option.contains(ruling.supersedes, rulingId),
    ),
    (ruling) => ruling.rulingId,
  )

/**
 * The rulings of one path in force (dogfood-18 owner ruling 2): each not
 * superseded by a later ruling among `rulings`, in their order.
 */
export const rulingsInForce = (
  rulings: ReadonlyArray<TaskRulingAdded>,
): ReadonlyArray<TaskRulingAdded> =>
  Arr.filter(rulings, (ruling) =>
    Option.isNone(supersederOf(rulings, ruling.rulingId)),
  )

/**
 * Whether a new ruling of `taskPath` may supersede `supersedes` (dogfood-18
 * owner ruling 1): nothing to judge when it supersedes none;
 * `TaskRulingUnknown` when no ruling of the path, `rulings`, has that id,
 * a ruling of another path included; `TaskRulingSupersededAlready` when a
 * later ruling already superseded it.
 */
export const supersedesAllowed = (
  rulings: ReadonlyArray<TaskRulingAdded>,
  taskPath: string,
  supersedes: Option.Option<TaskRulingId>,
): Result.Result<void, TaskRulingUnknown | TaskRulingSupersededAlready> =>
  Option.match(supersedes, {
    onNone: () => Result.void,
    onSome: (rulingId) => supersedable(rulings, taskPath, rulingId),
  })

/**
 * The qualified ids a ruling records from `settled` (dogfood-18 owner
 * ruling 1): `<reviewOpId>:<findingId>` for each, each recorded once, at
 * its first position, so `F2, F1, F2` of one review records `F2, F1`.
 */
export const settledIds = (
  settled: ReadonlyArray<SettledFinding>,
): ReadonlyArray<string> =>
  Arr.dedupe(
    Arr.map(settled, (finding) =>
      qualifiedFindingId(finding.reviewOpId, finding.findingId),
    ),
  )

/**
 * The qualified ids the rulings `inForce` settle together (dogfood-18
 * owner ruling 2): a finding is settled when a ruling in force cites it,
 * matched by its qualified id, never by its bare finding id.
 */
export const settledByRulings = (
  inForce: ReadonlyArray<TaskRulingAdded>,
): ReadonlyArray<string> => Arr.flatMap(inForce, (ruling) => ruling.settles)

/**
 * The session rulings `session open` copies from the task rulings
 * `inForce` (dogfood-18 owner rulings 4 and 14): one `RulingAdded` each,
 * in task-ruling order, with session ids `R1` to `Rn`, the text as
 * recorded, no `supersedes`, since only rulings in force are copied, and
 * `fromTaskRuling` naming the source's own path spelling, id and digest.
 */
export const copiedRulings = (
  inForce: ReadonlyArray<TaskRulingAdded>,
  sessionId: SessionId,
): ReadonlyArray<RulingAdded> =>
  Arr.map(
    inForce,
    (ruling, index) =>
      new RulingAdded({
        sessionId,
        rulingId: RulingId.make(`R${globalThis.String(index + 1)}`),
        text: ruling.text,
        supersedes: Option.none(),
        fromTaskRuling: Option.some({
          taskPath: ruling.taskPath,
          rulingId: ruling.rulingId,
          taskSha256: ruling.taskSha256,
        }),
      }),
  )

/**
 * The path's `rulings` as `task status` shows them (dogfood-18 owner ruling
 * 11): in id order by number, each with its digest, the ruling that
 * superseded it or none when it is in force, what it settles and its text.
 */
export const rulingsShown = (
  rulings: ReadonlyArray<TaskRulingAdded>,
): ReadonlyArray<TaskRulingShown> =>
  Arr.map(
    Arr.sort(
      rulings,
      Order.mapInput(byNumber, (ruling: TaskRulingAdded) => ruling.rulingId),
    ),
    (ruling) =>
      new TaskRulingShown({
        rulingId: ruling.rulingId,
        taskSha256: ruling.taskSha256,
        supersededBy: supersederOf(rulings, ruling.rulingId),
        settles: ruling.settles,
        text: ruling.text,
      }),
  )

/**
 * `rulingId` judged as the target of `--supersedes` among the path's `rulings`.
 */
const supersedable = (
  rulings: ReadonlyArray<TaskRulingAdded>,
  taskPath: string,
  rulingId: TaskRulingId,
): Result.Result<void, TaskRulingUnknown | TaskRulingSupersededAlready> =>
  Arr.some(rulings, (ruling) => ruling.rulingId === rulingId)
    ? Option.match(supersederOf(rulings, rulingId), {
        onNone: () => Result.void,
        onSome: (supersededBy) =>
          Result.fail(
            new TaskRulingSupersededAlready({
              taskPath,
              rulingId,
              supersededBy,
            }),
          ),
      })
    : Result.fail(new TaskRulingUnknown({ taskPath, rulingId }))
