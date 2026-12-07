// `task review` outcomes: a usage-limit cutoff is RateLimited (dogfood-25
// owner ruling 15), a crash is Crashed and a review with no findings block
// is Unclassified, each with no findings, a clean review is Success with a
// draft, a
// stream that started no thread records the rollout missing, and an
// unreadable shared ledger does not stop the review.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { RolloutMissing } from "../../src/domain/events.ts"
import { LedgerBusy, type LedgerStore } from "../../src/domain/ledger.ts"
import {
  Crashed,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { inspectPath } from "../../src/runtime/file-presence.ts"
import {
  codexReview,
  codexThreadId,
  threadStartedLine,
} from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  codexReviewFindings,
  findingsReviewMessage,
} from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  exitedWith,
  killedBy,
} from "../fixtures/clients/fake-client.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  cleanWorktree,
  reviewedTask,
  taskReviewFileNames,
} from "./task-review-fixtures.ts"
import { digestOf, lastRecord } from "./task-review-main-fixtures.ts"

/** Whether the state directory holds a findings draft of a task review. */
const hasDraft = (harness: Harness) =>
  Arr.some(taskReviewFileNames(harness), (name) =>
    name.endsWith(".findings-draft.md"),
  )

const crashedRecordsNoFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, {
      ...codexReviewFindings,
      exit: killedBy("SIGKILL"),
    })
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Crashed({ signal: "SIGKILL" }))
    expect(recorded.findings).toEqual(Option.none())
    expect(hasDraft(harness)).toBe(false)
    expect(recorded.files.draft).toEqual(Option.none())
  })

/**
 * Codex cut off by its usage limit: an `error` event and a `turn.failed`
 * after the turn started, exit code 1, and a final message that still
 * holds a valid findings block. The classifier is shared, so since
 * dogfood-25 (owner rulings 11 and 15) the cutoff is `RateLimited` with no
 * window; it was `Unclassified` before (coordinator's ruling R1 on F5).
 * Either way it is unusable and records no findings and no draft.
 */
const codexCutoff: ClientScript = {
  lines: [
    threadStartedLine(codexThreadId),
    '{"type": "turn.started"}',
    `{"type": "error", "message": "You've hit your usage limit."}`,
    `{"type": "turn.failed", "error": {"message": "You've hit your usage ` +
      `limit."}}`,
  ],
  exit: exitedWith(1),
  lastMessage: findingsReviewMessage,
  rollouts: [codexThreadId],
}

const cutoffRecordsNoFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexCutoff)
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new RateLimited({ windows: [] }))
    expect(recorded.findings).toEqual(Option.none())
    expect(hasDraft(harness)).toBe(false)
    expect(recorded.files.draft).toEqual(Option.none())
    expect(readFileSync(recorded.files.handoff.path, "utf8")).toBe(
      findingsReviewMessage,
    )
  })

const noBlockRecordsNoFindings = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(
      harness,
      codexReview("The task reads well, and I give no block.\n"),
    )
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.findings).toEqual(Option.none())
    expect(hasDraft(harness)).toBe(false)
  })

const cleanRecordsEmptyList = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexReviewClean)
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Success())
    expect(recorded.findings).toEqual(Option.some([]))
    expect(hasDraft(harness)).toBe(true)
    expect(Option.map(recorded.files.draft, (draft) => draft.sha256)).toEqual(
      Option.some(
        digestOf(
          `${harness.dir}/task-review.${recorded.opId}.findings-draft.md`,
        ),
      ),
    )
  })

/** A ledger whose every transaction fails as a busy ledger does. */
const busyLedger: LedgerStore = {
  transact: () => Effect.fail(new LedgerBusy()),
}

/**
 * Correction 2, finding F3: the `TaskReview` rules refuse no quota hold
 * and the ledger releases only quota holds, so a task review reads no
 * ledger, and one that cannot be read does not stop it. A review that
 * still took a ledger transaction for its holds fails here with
 * `LedgerBusy`.
 */
const busyLedgerIgnored = (harness: Harness) =>
  Effect.gen(function* () {
    const broken: SessionContext = {
      ...harness.context,
      capabilities: { ...harness.context.capabilities, ledger: busyLedger },
    }
    harness.client.enqueue(codexReviewClean)
    const recorded = yield* taskReview(
      {
        capabilities: {
          ...broken.capabilities,
          inspectPath,
          readUncommitted: cleanWorktree,
        },
        settings: broken.settings,
      },
      { taskFile: harness.taskFile, includes: [] },
    )
    expect(recorded.outcome).toEqual(new Success())
  })

const noThreadRecordsMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, {
      ...codexReviewClean,
      lines: Arr.drop(codexReviewClean.lines, 1),
    })
    const recorded = yield* lastRecord(harness)
    expect(Schema.is(RolloutMissing)(recorded.rollout)).toBe(true)
    expect(recorded.outcome).toEqual(new Success())
  })

describe("task review", () => {
  it.effect(
    "records a Codex usage-limit cutoff as RateLimited, findings absent " +
      "and no draft",
    () => withHarness({}, cutoffRecordsNoFindings),
  )
  it.effect("records a crashed review with findings absent and no draft", () =>
    withHarness({}, crashedRecordsNoFindings),
  )
  it.effect(
    "records a review with no findings block as Unclassified, findings " +
      "absent and no draft",
    () => withHarness({}, noBlockRecordsNoFindings),
  )
  it.effect(
    "records a clean review as Success with an empty list and a draft",
    () => withHarness({}, cleanRecordsEmptyList),
  )
  it.effect(
    "records the rollout missing when the stream started no thread",
    () => withHarness({}, noThreadRecordsMissing),
  )
  it.effect("runs when the shared ledger cannot be read", () =>
    withHarness({}, busyLedgerIgnored),
  )
})
