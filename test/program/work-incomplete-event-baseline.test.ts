// Dogfood-45 ruling 3: unmarked implements and corrections retain their
// event sequence and payloads. Only the brief digest changes, derived
// from the independent brief golden.
import { expect, it } from "@effect/vitest"
import { Array as Arr, Clock, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { SnapshotKept } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations } from "../../src/domain/session.ts"
import { treeA } from "../features/session-fixtures.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import { rolloutName, rolloutText } from "../fixtures/clients/fake-client.ts"
import { withDenials } from "../format/brief-fixtures.ts"
import { correctOpening } from "../format/editing-brief-goldens.ts"
import { codexOnlyClients, withScratch } from "./codex-editing-fixtures.ts"
import {
  corrected,
  eventsWhere,
  implemented,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import {
  nowMono,
  repositoryHarnessMillis,
} from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  claudeImplement,
  codexBrief,
  codexSuccess,
  digest,
  type ExpectedAttempt,
  finishedEvents,
  intentEvents,
  kept,
  opId,
  sessionId,
} from "./work-incomplete-event-fixtures.ts"

const unmarked = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const before = yield* eventsOf(harness)
    const endedAt = yield* Clock.currentTimeMillis
    yield* implemented(harness, claudeSuccess)
    const stem = `${harness.dir}/${sessionId}.${opId}`
    const events = yield* eventsOf(harness)
    const attempt = claudeImplement()
    expect(events).toEqual([
      ...before,
      ...intentEvents(stem, attempt),
      ...finishedEvents(stem, endedAt, attempt),
      kept(attempt, "KeptAtEnd", "end"),
    ])
  })

it.effect("an unmarked implement retains every event payload", () =>
  withHarness({}, unmarked),
)

/** The scripts leave the repository unchanged from its open snapshot. */
const openSnapshot = (harness: Harness) =>
  Effect.flatMap(eventsWhere(harness, Schema.is(SnapshotKept)), (snapshots) =>
    Effect.fromOption(Arr.head(snapshots)),
  )

const unmarkedCodex = (plain: Harness) =>
  Effect.gen(function* () {
    const harness = { ...plain, context: withScratch(plain) }
    yield* opened(harness)
    const before = yield* eventsOf(harness)
    const snapshot = yield* openSnapshot(harness)
    const attempt: ExpectedAttempt = {
      ...claudeImplement(),
      baseRevision: harness.base,
      snapshot,
      client: Clients.Codex,
      waiverId: Option.some("id-4"),
      brief: codexBrief,
    }
    const endedAt = yield* Clock.currentTimeMillis
    yield* implemented(harness, codexSuccess, true)
    const stem = `${harness.dir}/${sessionId}.${opId}`
    expect(yield* eventsOf(harness)).toEqual([
      ...before,
      {
        _tag: "HoldCreated",
        hold: {
          _tag: "Quota",
          provider: Clients.Codex,
          windows: [],
          heldMono: Option.some(nowMono),
          ledgerSeq: 2,
        },
      },
      { _tag: "Waived", provider: Clients.Codex, waiverId: "id-4" },
      ...intentEvents(stem, attempt),
      ...finishedEvents(stem, endedAt, attempt),
      {
        _tag: "ReviewRolloutRecorded",
        sessionId,
        opId,
        threadId: codexThreadId,
        sourcePath:
          `${harness.dir}/codex-home/codex/sessions/2026/11/29/` +
          rolloutName(codexThreadId),
        rolloutPath: `${stem}.rollout.jsonl`,
        rolloutSha256: digest(rolloutText(codexThreadId)),
      },
      kept(attempt, "KeptAtEnd", "end"),
    ])
  })

const findings =
  "# Findings\n\n## id-4:F1 (major)\n\n" +
  "File: `greeting.txt`\n\nThe greeting lacks a name.\n"

const correctionBrief = (tree: string) => {
  const opening = correctOpening
    .replace(treeA, tree)
    .replace("F1: fix it.", findings.trimEnd())
  return withDenials(`${opening}\n`)
}

const unmarkedCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const snapshot = yield* openSnapshot(harness)
    yield* implemented(harness, claudeSuccess)
    yield* reviewed(harness)
    const before = yield* eventsOf(harness)
    const attempt: ExpectedAttempt = {
      ...claudeImplement(),
      opId: "id-7",
      grantId: "id-8",
      step: { role: Roles.Corrector, round: 1 },
      baseRevision: harness.base,
      snapshot,
      brief: correctionBrief(snapshot.tree),
    }
    const endedAt = yield* Clock.currentTimeMillis
    yield* corrected(harness, claudeSuccess)
    const stem = `${harness.dir}/${sessionId}.${attempt.opId}`
    expect(yield* eventsOf(harness)).toEqual([
      ...before,
      {
        _tag: "ReviewChecked",
        sessionId,
        reviewOpId: "id-4",
        reviewedTree: snapshot.tree,
        currentTree: snapshot.tree,
        changes: Option.none(),
      },
      {
        _tag: "HandoffApproved",
        sessionId,
        fromOpId: "id-4",
        toRole: Roles.Corrector,
        tree: snapshot.tree,
        findingsSha256: Option.some(digest(findings)),
        attests: Attestations.QuiescenceAndInspection,
      },
      ...intentEvents(stem, attempt),
      ...finishedEvents(stem, endedAt, attempt),
      kept(attempt, "KeptAtEnd", "end"),
    ])
  })

it.effect(
  "an unmarked Codex implement retains every event payload",
  () =>
    withHarness({ repository: true, clients: codexOnlyClients }, unmarkedCodex),
  repositoryHarnessMillis,
)

it.effect(
  "an unmarked correct retains every event payload",
  () => withHarness({ repository: true }, unmarkedCorrect),
  repositoryHarnessMillis,
)
