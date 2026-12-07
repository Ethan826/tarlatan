// The default schedule through Program, flagless (dogfood-24 owner rulings
// 5, 6 and 13): implement; review is Codex whole and asks for changes;
// correct; review is Claude since-last, its intent Claude's, its scope since
// the first review's tree, which its brief names, with no `ClientChosen`; it
// passes, and close is refused with `GateReviewOwed { gate: codex }`; review
// is Codex whole, the gate; close finishes. Rule 2 (design F3): after every
// finding of the first review is overruled and a correction runs, the next
// flagless review is Claude since-last, not the gate. Counterexamples: a
// Claude since-last review counted as the gate; the gate scheduled on an
// unverified correction.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  BriefRecorded,
  ClientChosen,
  FindingsRecorded,
  SnapshotKept,
} from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { KeptAtStart } from "../../src/domain/kept-points.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { overrule } from "../../src/program/rulings.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterFindings,
  corrected,
  eventsWhere,
  finished,
  reviewed,
} from "./handoff-steps.ts"
import { gateOwedAtClose, launchedAs } from "./schedule-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Whether `kept` is attempt `opId`'s kept start. */
const isStartOf = (opId: OpId) => (kept: SnapshotKept) =>
  Schema.is(KeptAtStart)(kept.point) && kept.point.opId === opId

/** The tree review `opId` was given: its kept start. */
const startTreeOf = (harness: Harness, opId: OpId) =>
  Effect.map(eventsWhere(harness, Schema.is(SnapshotKept)), (kept) =>
    Option.map(Arr.findFirst(kept, isStartOf(opId)), (each) => each.tree),
  )

/** The text of the brief attempt `opId` was launched with. */
const briefTextOf = (harness: Harness, opId: OpId) =>
  Effect.map(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
    Option.map(
      Arr.findFirst(briefs, (each) => each.opId === opId),
      (brief) => readFileSync(brief.briefPath, "utf8"),
    ),
  )

const defaultSchedule = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const recorded = yield* eventsWhere(harness, Schema.is(FindingsRecorded))
    const firstOp = yield* Effect.fromOption(
      Option.map(Arr.head(recorded), (each) => each.reviewOpId),
    )
    expect(yield* launchedAs(harness, firstOp)).toMatchObject({
      client: Option.some(Clients.Codex),
      scope: Option.some(ReviewScopes.Whole),
    })
    yield* corrected(harness)
    const between = yield* reviewed(harness, claudeReviewClean)
    const firstTree = yield* startTreeOf(harness, firstOp)
    expect(yield* launchedAs(harness, between.opId)).toEqual({
      client: Option.some(Clients.Claude),
      scope: Option.some(ReviewScopes.SinceLast),
      sinceTree: firstTree,
    })
    const tree = yield* Effect.fromOption(firstTree)
    const brief = yield* briefTextOf(harness, between.opId)
    expect(Option.exists(brief, (text) => text.includes(tree))).toBe(true)
    expect(yield* eventsWhere(harness, Schema.is(ClientChosen))).toEqual([])
    yield* gateOwedAtClose(harness, Clients.Codex)
    const gate = yield* reviewed(harness, codexReviewClean)
    expect(yield* launchedAs(harness, gate.opId)).toMatchObject({
      client: Option.some(Clients.Codex),
      scope: Option.some(ReviewScopes.Whole),
    })
    const closed = yield* finished(harness)
    expect(closed.how).toBe(CloseKinds.Finished)
  })

const betweenAfterOverrules = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const recorded = yield* eventsWhere(harness, Schema.is(FindingsRecorded))
    const findings = Arr.flatMap(recorded, (each) => each.findings)
    for (const finding of findings)
      yield* overrule(harness.context, {
        findingId: finding.id,
        note: "Not a defect.",
        reviewOpId: Option.none(),
      })
    yield* corrected(harness)
    const next = yield* reviewed(harness, claudeReviewClean)
    expect(yield* launchedAs(harness, next.opId)).toMatchObject({
      client: Option.some(Clients.Claude),
      scope: Option.some(ReviewScopes.SinceLast),
    })
  })

describe("the default schedule through Program, flagless", () => {
  const clients = defaultSourcedPolicy
  it.effect(
    "runs Codex whole, Claude since-last, then the Codex gate, and closes",
    () => withHarness({ repository: true, clients }, defaultSchedule),
    repositoryHarnessMillis,
  )
  it.effect(
    "schedules Claude since-last after an all-overruled review's correction",
    () => withHarness({ repository: true, clients }, betweenAfterOverrules),
    repositoryHarnessMillis,
  )
})
