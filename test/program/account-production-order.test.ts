// `tl account` walks the order production appends (review mxml0ey0-tof2hb
// F1; regression guard): the real commands, over a real repository, write
// each attempt's `Intended` before its start's `SnapshotKept` (batch I)
// and its `Finished` before its end's (batch F), with other events between;
// the shared fixture's `attempt` follows that very order; and the walk over
// the log the commands wrote links every attempt, by op, at its end tree's
// position, with no stop. Counterexamples: a walk that requires the start
// kept before the intent, or the end before the finish (it stopped at the
// first intent); a fixture in an order production never writes.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { AccountRowKinds } from "../../src/domain/account-vocabularies.ts"
import { AccountLink } from "../../src/domain/account.ts"
import {
  Finished,
  Intended,
  type LoggedEvent,
  LogPosition,
  SnapshotKept,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { KeptAtEnd, KeptAtStart } from "../../src/domain/kept-points.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { spansOf } from "../../src/features/account-session.ts"
import { walkSession } from "../../src/features/account-walk.ts"
import {
  type CorrectionNeed,
  correctionNeeds,
} from "../../src/features/account-corrections.ts"
import { attempt, op, treeOf } from "../features/account-fixtures.ts"
import { afterFindings, corrected } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** What `event` is to attempt `opId`'s tree events, or null. */
const labelOf = (event: ProjectEvent, opId: OpId): string | null => {
  if (Schema.is(Intended)(event)) return event.opId === opId ? "intent" : null
  if (Schema.is(Finished)(event)) return event.opId === opId ? "finish" : null
  if (!Schema.is(SnapshotKept)(event)) return null
  const point = event.point
  if (Schema.is(KeptAtStart)(point)) return point.opId === opId ? "start" : null
  if (Schema.is(KeptAtEnd)(point)) return point.opId === opId ? "end" : null
  return null
}

/** Attempt `opId`'s tree events in `events`, in order. */
const sequenceOf = (events: ReadonlyArray<ProjectEvent>, opId: OpId) =>
  events.flatMap((event) => {
    const label = labelOf(event, opId)
    return label === null ? [] : [label]
  })

/** The position of attempt `opId`'s kept end tree in `logged`. */
const endAt = (logged: ReadonlyArray<LoggedEvent>, opId: OpId) =>
  logged.find((entry) => labelOf(entry.event, opId) === "end")?.position

/** The row kind of an attempt in `role`. */
const kindOf = (role: Role) =>
  role === Roles.Implementer
    ? AccountRowKinds.Implementer
    : role === Roles.Reviewer
      ? AccountRowKinds.Review
      : AccountRowKinds.Correction

/** The kinds of an attempt's own link. */
const attemptKinds: ReadonlyArray<string> = [
  AccountRowKinds.Implementer,
  AccountRowKinds.Review,
  AccountRowKinds.Correction,
]

/** The walk's attempt links as their kind, position and operation. */
const attemptRowsOf = (rows: ReadonlyArray<unknown>) =>
  rows
    .filter(Schema.is(AccountLink))
    .filter((link) => attemptKinds.includes(link.kind))
    .map((link) => [link.kind, link.position, Option.getOrNull(link.opId)])

const walksProductionOrder = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    const logged = yield* harness.context.capabilities.log.readFrom(
      LogPosition.make(0),
    )
    const events = logged.map((entry) => entry.event)
    const intents = events.filter(Schema.is(Intended))
    expect(intents.map((intent) => intent.step.role)).toEqual([
      Roles.Implementer,
      Roles.Reviewer,
      Roles.Corrector,
    ])
    const fixture = attempt(1, Roles.Implementer, treeOf("1"), treeOf("2"))
    const order = sequenceOf(fixture, op(1))
    expect(order).toEqual(["intent", "start", "finish", "end"])
    for (const intent of intents)
      expect(sequenceOf(events, intent.opId)).toEqual(order)
    const span = yield* Effect.fromOption(Arr.last(spansOf(logged)))
    const walk = walkSession(span)
    expect(walk.stop).toEqual(Option.none())
    expect(attemptRowsOf(walk.rows)).toEqual(
      intents.map((intent) => [
        kindOf(intent.step.role),
        endAt(logged, intent.opId),
        intent.opId,
      ]),
    )
    const needs = correctionNeeds(span, walk.rows)
    expect(needs.map(approvedDigestOf)).toEqual([true])
  })

/**
 * Whether a correction's approval was found where the account looks for
 * it, right before its intent, with the digest of its copy (dogfood-40b2
 * ruling 1; regression guard).
 */
const approvedDigestOf = (need: CorrectionNeed) =>
  Option.isSome(Option.flatMap(need.approval, (each) => each.findingsSha256))

describe("tl account over the order production appends", () => {
  it.effect(
    "links every attempt a real session wrote, at its end tree, by op",
    () => withHarness({ repository: true }, walksProductionOrder),
    repositoryHarnessMillis,
  )
})
