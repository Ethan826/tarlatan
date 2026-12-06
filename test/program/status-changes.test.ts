// `status`'s logged changes and current tree through Program (dogfood-22
// owner ruling 11): `changes` lists the open session's two changes in log
// order, another session's change between them left out, each patch intact
// until its file is altered; `state.session.currentTree` is the last
// change's tree; both are empty or none once the session closes. Status
// takes no snapshot.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { CloseKinds, SessionId, Sha256 } from "../../src/domain/session.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { closeSession } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { changed, fakeChangeGit, freshPatchScript } from "./change-steps.ts"
import { driftedTo, editedTree, secondTree } from "./drift-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { fakeKeptTree } from "./session-harness-fakes.ts"
import { append, opened } from "./session-steps.ts"

/** `tl change` with the fake patch read. */
const fakeChanged = (harness: Harness) =>
  changed(harness, Option.some(fakeChangeGit([], freshPatchScript())))

/** Another session's change, which this session's status must leave out. */
const otherSessionChange = new ChangeRecorded({
  sessionId: SessionId.make("s-other"),
  opId: OpId.make("op-other"),
  by: ChangeAuthors.Coordinator,
  note: "Not this session's.",
  from: fakeKeptTree,
  to: secondTree,
  paths: [],
  patchFile: "/nowhere/s-other.op-other.change.patch",
  patchDigest: Sha256.make("0".repeat(64)),
})

/** The open session's current tree as status shows it. */
const shownCurrentTree = (harness: Harness) =>
  Effect.map(status(harness.status), (report) =>
    Option.flatMap(openSessionOf(report.state), (open) => open.currentTree),
  )

const changesListed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    driftedTo(harness, editedTree, ["greeting.txt"])
    yield* fakeChanged(harness)
    yield* append(harness, [otherSessionChange])
    driftedTo(harness, secondTree, ["greeting.txt"])
    yield* fakeChanged(harness)
    const ownChanges = Arr.filter(
      Arr.filter(yield* eventsOf(harness), Schema.is(ChangeRecorded)),
      (change) => change.sessionId !== otherSessionChange.sessionId,
    )
    expect(ownChanges).toHaveLength(2)
    const snapshots = harness.snapshotCalls.length
    const report = yield* status(harness.status)
    expect(report.changes).toEqual(
      Arr.map(ownChanges, (change) => ({ change, patchIntact: true })),
    )
    expect(yield* shownCurrentTree(harness)).toEqual(Option.some(secondTree))
    const [first, second] = ownChanges
    writeFileSync(first?.patchFile ?? "", "altered\n")
    expect((yield* status(harness.status)).changes).toEqual([
      { change: first, patchIntact: false },
      { change: second, patchIntact: true },
    ])
    expect(harness.snapshotCalls).toHaveLength(snapshots)
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect((yield* status(harness.status)).changes).toEqual([])
    expect(yield* shownCurrentTree(harness)).toEqual(Option.none())
  })

describe("status's logged changes", () => {
  it.effect(
    "lists the open session's changes in order with their patches' " +
      "integrity and its current tree, and none after close",
    () => withHarness({}, changesListed),
  )
})
