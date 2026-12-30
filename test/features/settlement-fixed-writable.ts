// Whether a fixed history of dogfood-56 is one the commands can write
// (coordinator ruling R15, review my95ox2f-f12lh8 F2): at each launch,
// retry, back-up and change, the rules allow the command in the log
// before its batch, given what Program would observe. A launch is judged
// on the tree it was handed, a back-up on the session's current tree with
// the kept tree Features' lookup finds for its target, a retry with its
// attempt's kept start, and a change on its own `to`. Its first event
// starts the batch: `SnapshotTaken`, `ReviewChecked`, `HandoffApproved`
// and `ClientChosen` run back from an `Intended`, a `SnapshotKept` comes
// right before a `ChangeRecorded`.
import { expect } from "@effect/vitest"
import { Option, Schema } from "effect"
import {
  BackUpRequested,
  ChangeRecorded,
  ClientChosen,
  HandoffApproved,
  Intended,
  RetryRequested,
  ReviewChecked,
  SnapshotKept,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { SessionCommand } from "../../src/domain/session.ts"
import { BackUp, LogChange, Retry } from "../../src/domain/session-commands.ts"
import { Allowed, Refusal } from "../../src/features/command-rules.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import { backUpKept, keptSnapshotsIn } from "../../src/features/kept-trees.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { decide, good } from "./command-fixtures.ts"
import { observed } from "./command-snapshot-fixtures.ts"
import { openTree } from "./line-requests.ts"
import { lineIn, sessionIn } from "./session-line-steps.ts"
import { launchCommandOf } from "./session-line-step-checks.ts"
import { keptStartIn } from "./session-model-launch.ts"

/** A command judged at one event: the command, its checks, its batch. */
interface Judged {
  readonly command: SessionCommand
  readonly checks: CommandChecks
  readonly start: number
}

/** Whether `event` may open a launch's batch I before its `Intended`. */
const opensLaunch = (event: ProjectEvent | undefined) =>
  Schema.is(SnapshotTaken)(event) ||
  Schema.is(ReviewChecked)(event) ||
  Schema.is(HandoffApproved)(event) ||
  Schema.is(ClientChosen)(event)

/** The index of the first event of the launch whose `Intended` is at `at`. */
const launchStart = (events: ReadonlyArray<ProjectEvent>, at: number) => {
  let start = at
  while (start > 0 && opensLaunch(events[start - 1])) start -= 1
  return start
}

/** The session's current tree after `log`; the open tree when unknown. */
const currentAfter = (log: ReadonlyArray<ProjectEvent>): Revision =>
  Option.getOrElse(
    Option.flatMap(
      openSessionOf(foldSession(log).state),
      (open) => open.currentTree,
    ),
    () => openTree,
  )

/** The launch of `intent` at `at`, on the tree its batch hands over. */
const launchJudged = (
  events: ReadonlyArray<ProjectEvent>,
  at: number,
  intent: Intended,
): Judged => {
  const start = launchStart(events, at)
  const batch = events.slice(start, at)
  const handed = batch.find(Schema.is(HandoffApproved))
  const tree = handed?.tree ?? currentAfter(events.slice(0, start))
  const checks = {
    ...good,
    provider: intent.client,
    snapshot: observed(tree),
  }
  return { command: launchCommandOf(intent.step.role), checks, start }
}

/** The back-up `request` at `at`, as Program observes it. */
const backUpJudged = (
  events: ReadonlyArray<ProjectEvent>,
  at: number,
  request: BackUpRequested,
): Judged => {
  const log = events.slice(0, at)
  const keptTarget = backUpKept(
    sessionIn(log),
    lineIn(log),
    request.target,
    keptSnapshotsIn(log),
  )
  const command = new BackUp({
    target: request.target,
    keepCount: request.keepCount,
  })
  const snapshot = observed(currentAfter(log))
  return { command, checks: { ...good, keptTarget, snapshot }, start: at }
}

/** The command the event at `at` was appended by, if it is one we judge. */
const judgedAt = (
  events: ReadonlyArray<ProjectEvent>,
  at: number,
): Option.Option<Judged> => {
  const event = events[at]
  if (Schema.is(Intended)(event))
    return Option.some(launchJudged(events, at, event))
  if (Schema.is(BackUpRequested)(event))
    return Option.some(backUpJudged(events, at, event))
  if (Schema.is(RetryRequested)(event)) {
    const keptStart = keptStartIn(events.slice(0, at), event.endedOpId)
    const checks = { ...good, keptStart }
    return Option.some({ command: new Retry(), checks, start: at })
  }
  if (Schema.is(ChangeRecorded)(event)) {
    const kept = Schema.is(SnapshotKept)(events[at - 1]) ? 1 : 0
    const checks = { ...good, snapshot: observed(event.to) }
    return Option.some({ command: new LogChange(), checks, start: at - kept })
  }
  return Option.none()
}

/**
 * Each launch, retry, back-up and change of `events` the rules refuse in
 * the log before its batch: the command, the event's index and the
 * reasons' tags.
 */
export const refusedCommands = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<string> =>
  events.flatMap((_, at) =>
    Option.match(judgedAt(events, at), {
      onNone: () => [],
      onSome: ({ command, checks, start }) => {
        const verdict = decide(command, events.slice(0, start), checks)
        if (Schema.is(Allowed)(verdict)) return []
        const reasons = verdict.reasons.map((reason) =>
          memberName(Refusal.members, reason),
        )
        const name = memberName(SessionCommand.members, command)
        return [`${name} at event ${String(at)}: ${reasons.join()}`]
      },
    }),
  )

/** Checks that the rules allow every command of `events`, named `name`. */
export const writableChecked = (
  events: ReadonlyArray<ProjectEvent>,
  name: string,
) => {
  expect(refusedCommands(events), name).toEqual([])
}
