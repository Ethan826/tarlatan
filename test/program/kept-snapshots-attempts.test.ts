// Snapshots kept by ref through the session commands (v0.2.0 design,
// "What is kept"; dogfood-8 owner rulings 2 to 6), over a real repository:
// every attempt keeps a start and an end tree and the session one at
// open, each on its own ref whose commit holds the recorded tree and has
// the session's base as its parent; no ref is written twice (claim C7);
// a refused snapshot at open or at implement's start stops the command
// before its batch, and one at the end leaves batch F without its
// `KeptAtEnd`; `close --finished` removes the session's refs and the
// other closes keep them; status lists every ref with orphans marked, a
// dangling symbolic ref git's own listing skips among them (review 2 F2);
// a file under the prefix that is no ref aborts neither status nor the
// close (review 3 F4); and in a reftable repository status shows the
// listing incomplete with its reason, and `close --finished` succeeds,
// deleting what it lists and leaving a dangling symbolic ref (review 3 F3),
// an alias of the open ref that sorts after it included; and a dangling
// symbolic ref stored as a symbolic link is listed and removed (review 3
// F3 re-review); a session directory linked to `refs/heads` makes the
// close delete no branch and report what remains (review F3A); and a ref
// whose object is missing fails neither status nor the close, which
// removes it with the healthy refs (dogfood-8a3 ruling 1).

// Snapshots kept by ref for each attempt, a correction, and a review whose
// worktree changed: the kept points a session records.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { writeFileSync } from "node:fs"
import { Intended, SnapshotTaken } from "../../src/domain/events.ts"
import { keptRefName } from "../../src/domain/kept-snapshots.ts"
import { KeptAtEnd, KeptAtStart } from "../../src/domain/kept-points.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { status } from "../../src/program/status.ts"
import { KeptRefsListed } from "../../src/program/status-entries.ts"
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
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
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
