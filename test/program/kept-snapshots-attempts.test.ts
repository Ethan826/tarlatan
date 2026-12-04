import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { writeFileSync } from "node:fs"
import { Intended, SnapshotTaken } from "../../src/domain/events.ts"
import {
  KeptAtEnd,
  KeptAtStart,
  keptRefName,
} from "../../src/domain/kept-snapshots.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { KeptRefsListed, status } from "../../src/program/status.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  correctorEdit,
  editing,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import {
  keptOf,
  allKeptRefs,
  commitOf,
  pointKey,
} from "./kept-snapshots-fixtures.ts"

/** A Codex review with findings that also edits the worktree while it runs. */
const reviewThatEdits: ClientScript = {
  ...codexFindings.codexReviewFindings,
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Changed during the review.\n")
  },
}

const everyAttemptKept = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness, editing("Hello, Grace.\n", "Named Grace."))
    expect((yield* reviewed(harness, codexReviewClean)).outcome).toEqual(
      new Success(),
    )
    const events = yield* eventsOf(harness)
    const intents = Arr.filter(events, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.step.role)).toEqual([
      Roles.Implementer,
      Roles.Reviewer,
      Roles.Corrector,
      Roles.Reviewer,
      Roles.Corrector,
      Roles.Reviewer,
    ])
    const kept = yield* keptOf(harness)
    const expectedPoints = [
      "open",
      ...Arr.flatMap(intents, (intent) => [
        `start:${intent.opId}`,
        `end:${intent.opId}`,
      ]),
    ]
    expect(Arr.map(kept, (event) => pointKey(event.point))).toEqual(
      expectedPoints,
    )
    const sessionId = yield* sessionIdOf(harness)
    expect(Arr.map(kept, (event) => event.ref)).toEqual(
      Arr.map(kept, (event) =>
        Option.getOrElse(keptRefName(sessionId, event.point), () => "unnamed"),
      ),
    )
    expect(Arr.length(Arr.dedupe(Arr.map(kept, (event) => event.ref)))).toBe(
      Arr.length(expectedPoints),
    )
    for (const event of kept) {
      expect(yield* commitOf(harness, event.ref)).toBe(
        `${event.tree} ${harness.base}`,
      )
    }
    expect(yield* allKeptRefs(harness)).toEqual(
      Arr.sort(
        Arr.map(kept, (event) => event.ref),
        String.Order,
      ),
    )
    const reviews = Arr.filter(
      intents,
      (intent) => intent.step.role === Roles.Reviewer,
    )
    const reviewStarts = Arr.filter(kept, (event) =>
      Arr.some(
        reviews,
        (intent) => pointKey(event.point) === `start:${intent.opId}`,
      ),
    )
    const taken = Arr.filter(events, Schema.is(SnapshotTaken))
    expect(Arr.map(reviewStarts, (event) => event.tree)).toEqual(
      Arr.map(taken, (event) => event.tree),
    )
  })

const reviewEndDiffers = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, reviewThatEdits)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    const kept = yield* keptOf(harness)
    const treeAt = (key: string) =>
      Option.map(
        Arr.findFirst(kept, (event) => pointKey(event.point) === key),
        (event) => event.tree,
      )
    const start = treeAt(`start:${recorded.opId}`)
    const end = treeAt(`end:${recorded.opId}`)
    expect(Option.isSome(start) && Option.isSome(end)).toBe(true)
    expect(end).not.toEqual(start)
    const shown = (yield* status(harness.status)).keptRefs
    const listedTrees = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) =>
          Arr.filter(session.refs, (ref) =>
            String.includes(recorded.opId)(ref.ref),
          ),
        ).map((ref) => ref.tree)
      : []
    expect(listedTrees).toEqual([end, start])
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([])
  })

const correctionKeptToo = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const recorded = yield* corrected(harness, correctorEdit)
    const [, , , , , start, end] = yield* keptOf(harness)
    expect([start?.point, end?.point]).toEqual([
      new KeptAtStart({ opId: recorded.opId }),
      new KeptAtEnd({ opId: recorded.opId }),
    ])
    expect(Option.some(start?.tree)).toEqual(
      Option.map(
        Arr.findLast(yield* eventsOf(harness), Schema.is(SnapshotTaken)),
        (taken) => taken.tree,
      ),
    )
    expect(end?.tree).not.toBe(start?.tree)
  })

describe("snapshots kept by ref", () => {
  it.effect(
    "keep every attempt's start and end and the open, each on a new ref " +
      "whose commit holds the tree over the base",
    () => withHarness({ repository: true }, everyAttemptKept),
    repositoryHarnessMillis,
  )
  it.effect(
    "keep a correction's start as its step-2 snapshot and its end as a " +
      "fresh one",
    () => withHarness({ repository: true }, correctionKeptToo),
    repositoryHarnessMillis,
  )
  it.effect(
    "a review whose worktree changed records an end tree unlike its start",
    () => withHarness({ repository: true }, reviewEndDiffers),
    repositoryHarnessMillis,
  )
})
