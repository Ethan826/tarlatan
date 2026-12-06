// The handoff commands' refusals (plan "Slice A2", handoff-refusals;
// "Quiescence, inspection and snapshots"): staging happens only after
// the attestation and every other prerequisite pass, and each refusal
// appends nothing. Here: a write during review or after a clean review,
// a report of another session and a report whose bytes changed.
// Split from handoff-refusals.test.ts; its full header is in
// handoff-refusals-attest.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  Finished,
  Intended,
  ReportRecorded,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { emptyDigest, fakeKeptTree } from "./session-harness-fakes.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  attestedClose,
  attestedCorrect,
  attestedReview,
} from "./handoff-commands.ts"
import {
  afterClean,
  afterFindings,
  implemented,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { head, repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, opened, refusedFor, tranche } from "./session-steps.ts"

const writeDuringReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    writeFileSync(
      `${harness.worktree.path}/greeting.txt`,
      "Changed while reviewed.\n",
    )
    yield* refusedFor(harness, attestedCorrect(harness), [
      "TreeChanged",
      "Drift",
    ])
    expect(harness.client.launches).toHaveLength(2)
  })

const writeBeforeClose = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    writeFileSync(
      `${harness.worktree.path}/extra.txt`,
      "Written after the review.\n",
    )
    yield* refusedFor(harness, attestedClose(harness), ["TreeChanged", "Drift"])
  })

const reportFromAnotherSession = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = OpId.make("op-x")
    const grantId = GrantId.make("grant-x")
    const sha = Sha256.make("0".repeat(64))
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role: Roles.Implementer, round: 0 },
        baseRevision: head,
        grantId,
        client: Clients.Claude,
        waiverId: Option.none(),
      }),
    ])
    // Its end tree kept for this session, so the current tree is known
    // (dogfood-22 owner ruling 4) and the report alone decides the review.
    yield* append(harness, [
      new Finished({ opId, outcome: new Success(), endedAt: 1 }),
      new SnapshotKept({
        sessionId: yield* sessionIdOf(harness),
        point: new KeptAtEnd({ opId }),
        tree: fakeKeptTree,
        ref: "refs/tarlatan/fake",
        excludeDigest: emptyDigest,
      }),
      new ReportRecorded({
        sessionId: SessionId.make("another-session"),
        opId,
        role: Roles.Implementer,
        rawPath: `${harness.dir}/raw`,
        rawSha256: sha,
        handoffPath: `${harness.dir}/handoff`,
        handoffSha256: sha,
      }),
    ])
    yield* refusedFor(harness, attestedReview(harness), ["ReportsNotIntact"])
    expect(yield* sessionIdOf(harness)).not.toBe("another-session")
    expect(harness.gitCalls).toEqual([])
  })

const reportBytesChanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness, claudeSuccess)
    const handoff = harness.trace
      .flatMap((entry) => (entry.kind === "publish" ? entry.items : []))
      .find((path) => String(path).endsWith(".handoff.md"))
    writeFileSync(String(handoff), "Edited after the fact.")
    yield* refusedFor(harness, attestedReview(harness), ["ReportsNotIntact"])
    expect(harness.gitCalls).toEqual([])
  })

describe("handoff refusals", () => {
  it.effect(
    "a write during review makes correct refuse",
    () => withHarness({ repository: true }, writeDuringReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "a write after a clean review makes close --finished refuse",
    () => withHarness({ repository: true }, writeBeforeClose),
    repositoryHarnessMillis,
  )
  it.effect(
    "a report recorded for another session is not this session's report",
    () => withHarness({}, reportFromAnotherSession),
  )
  it.effect("a report whose bytes changed refuses the review", () =>
    withHarness({}, reportBytesChanged),
  )
})
