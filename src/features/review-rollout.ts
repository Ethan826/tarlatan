// Which Codex rollout a review recorded (dogfood-9 owner ruling 8). A
// review's rollout is recorded only when its stream started exactly one
// thread, under exactly one id, and exactly one file named
// `rollout-*-<thread id>.jsonl` is in the reviewer's `CODEX_HOME/sessions`
// tree; anything else is a reason, in words, that the review records
// beside its outcome instead of the rollout. Status reads, for each
// review of the open session, which of the two events batch F recorded,
// or that it recorded neither.
import { Clients } from "../domain/clients.ts"
import { Array as Arr, Option, Result, Schema, String } from "effect"
import {
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
} from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { OpId, ThreadId } from "../domain/ids.ts"
import { Roles } from "../domain/roles.ts"
import type { OpenSession, SessionAttempt } from "../domain/session-state.ts"

/** A review's rollout event, either kind. */
export type RolloutEvent = ReviewRolloutRecorded | ReviewRolloutMissing

/**
 * One review of the open session and the rollout event batch F recorded for it,
 * if any.
 */
export interface ReviewRollout {
  readonly opId: OpId
  readonly recorded: Option.Option<RolloutEvent>
}

/** The start of every rollout file's name. */
const rolloutPrefix = "rollout-"

/** The end of every rollout file's name, after the thread id. */
const rolloutSuffix = ".jsonl"

/**
 * The one thread a review's stream started, from every `thread.started`
 * event read in order (Format's decoding of each): fails with the reason
 * when one of those events does not decode (its id is not Codex's shape,
 * or it has none), when there is none, or when they name more than one
 * distinct id. The same id twice is one thread.
 */
export const singleThread = (
  started: ReadonlyArray<Result.Result<ThreadId, string>>,
): Result.Result<ThreadId, string> => {
  const [ids, refused] = Arr.separate(started)
  return Arr.match(refused, {
    onNonEmpty: (reasons) =>
      Result.fail(
        `a thread.started event does not decode: ${Arr.headNonEmpty(reasons)}`,
      ),
    onEmpty: () => oneId(Arr.dedupe(ids)),
  })
}

/**
 * The one rollout of thread `threadId` among `paths`, every file found
 * under `CODEX_HOME/sessions`: the path whose last segment is
 * `rollout-<anything>-<threadId>.jsonl`. Fails with the reason when there
 * is none or more than one.
 */
export const singleRollout = (
  paths: ReadonlyArray<string>,
  threadId: ThreadId,
): Result.Result<string, string> =>
  Arr.match(Arr.filter(paths, isRolloutOf(threadId)), {
    onEmpty: () =>
      Result.fail(
        String.ReducerConcat.combineAll([
          `no rollout-*-${threadId}.jsonl is under the reviewer's `,
          "sessions directory",
        ]),
      ),
    onNonEmpty: (found) =>
      Arr.isReadonlyArrayEmpty(Arr.tailNonEmpty(found))
        ? Result.succeed(Arr.headNonEmpty(found))
        : Result.fail(
            String.ReducerConcat.combineAll([
              `${globalThis.String(Arr.length(found))} rollouts of thread `,
              `${threadId}: ${Arr.join(found, ", ")}`,
            ]),
          ),
  })

/**
 * Every review of the open session, in log order, with the last rollout
 * event `events` holds for it in that session; none for a review before
 * dogfood-9 or one that stopped before batch F.
 */
export const reviewRollouts = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ReviewRollout> => {
  const recorded = Arr.filter(
    events,
    isRolloutOfSession(session.opened.sessionId),
  )
  const rolloutFor = (attempt: SessionAttempt): ReviewRollout => ({
    opId: attempt.intent.opId,
    recorded: Arr.findLast(
      recorded,
      (event) => event.opId === attempt.intent.opId,
    ),
  })
  return Arr.map(Arr.filter(session.attempts, recordsRollout), rolloutFor)
}

/** The one id among distinct ids, or why there is not exactly one. */
const oneId = (ids: ReadonlyArray<ThreadId>): Result.Result<ThreadId, string> =>
  Arr.match(ids, {
    onEmpty: () => Result.fail("the review's stream started no thread"),
    onNonEmpty: (found) =>
      Arr.isReadonlyArrayEmpty(Arr.tailNonEmpty(found))
        ? Result.succeed(Arr.headNonEmpty(found))
        : Result.fail(
            String.ReducerConcat.combineAll([
              `the review's stream started `,
              `${globalThis.String(Arr.length(found))} threads: `,
              Arr.join(found, ", "),
            ]),
          ),
  })

/** Whether a path's last segment names a rollout of `threadId`. */
const isRolloutOf =
  (threadId: ThreadId) =>
  (path: string): boolean => {
    const name = Option.getOrElse(
      Arr.last(String.split(path, "/")),
      () => String.empty,
    )
    const suffix = `-${threadId}${rolloutSuffix}`
    return (
      String.startsWith(rolloutPrefix)(name) &&
      String.endsWith(suffix)(name) &&
      String.length(name) > String.length(rolloutPrefix) + String.length(suffix)
    )
  }

/** Whether an event is a rollout event of session `sessionId`. */
const isRolloutOfSession =
  (sessionId: string) =>
  (event: ProjectEvent): event is RolloutEvent =>
    (Schema.is(ReviewRolloutRecorded)(event) ||
      Schema.is(ReviewRolloutMissing)(event)) &&
    event.sessionId === sessionId

/**
 * Whether an attempt records a rollout: every review, which records one or
 * the reason it did not since dogfood-9 (a Claude review shows as not
 * recorded), and a Codex implement or correct, which records one as a
 * review does (Codex editing design, "Stream, handoff, cost and outcome").
 */
const recordsRollout = (attempt: SessionAttempt): boolean =>
  attempt.intent.step.role === Roles.Reviewer ||
  attempt.intent.client === Clients.Codex
