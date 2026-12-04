// `task ruling add`'s rules and `--settles` through the Program
// (dogfood-18 owner ruling 1): exactly the lock and no held restore, so
// it runs with no session and no recorded worktree, with a failing
// worktree check, a mismatched pin or a hold that is not a restore, and
// beside an open session or one awaiting a handoff without touching it;
// it is refused under a held restore, and with the lock held before it
// reads the task file. `--settles` names a recorded task review's finding
// of the path, at any digest, each qualified id recorded once.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  BackUpToOpen,
  FindingsRecorded,
  LockHeld,
  TaskRulingAdded,
} from "../../src/domain/events.ts"
import { RestoreHeld } from "../../src/features/command-rules.ts"
import { afterFindings } from "./handoff-steps.ts"
import { OpId } from "../../src/domain/ids.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { TaskFindingNotRecorded } from "../../src/domain/task-rulings.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { addTaskRuling } from "../../src/program/task-ruling.ts"
import {
  type InspectPath,
  inspectPath,
} from "../../src/runtime/file-presence.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { tryLock } from "../../src/runtime/project-lock.ts"
import { digestA } from "../features/task-ruling-fixtures.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import { append, failureHold, opened } from "./session-steps.ts"
import {
  digestNow,
  refusedUnchanged,
  resolved,
  ruled,
  seededReview,
} from "./task-ruling-fixtures.ts"

const settled = (op: string, findingId: string) => ({
  reviewOpId: OpId.make(op),
  findingId,
})

const noSessionNoWorktree = (harness: Harness) =>
  Effect.scoped(
    Effect.gen(function* () {
      const dir = mkdtempSync(`${tmpdir()}/tarlatan-ruling-`)
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          rmSync(dir, { recursive: true, force: true })
        }),
      )
      const log = yield* openProjectLog(`${dir}/log.sqlite`, 50)
      const options = {
        taskFile: harness.taskFile,
        text: "Rule.",
        supersedes: Option.none(),
        settles: [],
      }
      const added = yield* addTaskRuling(
        {
          capabilities: {
            log,
            lock: tryLock(`${dir}/lock.sqlite`),
            inspectPath,
          },
        },
        options,
      )
      expect(added.rulingId).toBe("T1")
    }),
  )

const unhealthyAllowed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* append(harness, [failureHold])
    expect((yield* ruled(harness)).rulingId).toBe("T1")
  })

/** The fold's state, the line and the session's rulings, which a task ruling leaves as they were. */
const sessionView = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) => {
    const { state } = foldSession(events)
    return { state, line: lineOf(events) }
  })

/**
 * Finding F3 of review mx922cdl-ofhv37: one `task ruling add` appends
 * exactly one event, a `TaskRulingAdded`. Run in both session states, so
 * an extra event appended beside an open session fails here even when
 * the fold leaves it unchanged.
 */
const ruledOnce = (harness: Harness) =>
  Effect.gen(function* () {
    const before = (yield* eventsOf(harness)).length
    yield* ruled(harness)
    const appended = Arr.drop(yield* eventsOf(harness), before)
    expect(appended.length).toBe(1)
    expect(Arr.every(appended, Schema.is(TaskRulingAdded))).toBe(true)
  })

const sessionUntouched = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const beforeOpen = yield* sessionView(harness)
    yield* ruledOnce(harness)
    expect(yield* sessionView(harness)).toEqual(beforeOpen)
    yield* implement(harness.context, { waive: false })
    const awaiting = yield* sessionView(harness)
    yield* ruledOnce(harness)
    expect(yield* sessionView(harness)).toEqual(awaiting)
  })

const restoreRefuses = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    const restoreRefusal = (error: unknown) =>
      Schema.is(CommandRefused)(error) &&
      error.reasons.length === 1 &&
      error.reasons.every(Schema.is(RestoreHeld))
    yield* refusedUnchanged(harness, ruled(harness), restoreRefusal)
  })

const lockHeldFirst = (harness: Harness) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* harness.context.capabilities.lock
      const inspected: Array<string> = []
      const recording: InspectPath = (path, maxBytes) => {
        inspected.push(path)
        return inspectPath(path, maxBytes)
      }
      yield* refusedUnchanged(
        harness,
        ruled(harness, {}, recording),
        Schema.is(LockHeld),
      )
      expect(inspected).toEqual([])
    }),
  )

const settlesRecorded = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    yield* seededReview(harness, "op-1", path, digestA, ["F1", "R2:F1"])
    yield* seededReview(harness, "op-2", path, digestNow(harness.taskFile), [
      "F1",
      "F2",
    ])
    const added = yield* ruled(harness, {
      settles: [
        settled("op-2", "F2"),
        settled("op-2", "F1"),
        settled("op-2", "F2"),
        settled("op-1", "F1"),
        settled("op-1", "R2:F1"),
      ],
    })
    expect(added.settles).toEqual([
      "op-2:F2",
      "op-2:F1",
      "op-1:F1",
      "op-1:R2:F1",
    ])
  })

const settlesRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    yield* seededReview(harness, "op-1", path, digestA, ["F1"])
    yield* seededReview(harness, "op-2", path, digestNow(harness.taskFile), [
      "F2",
    ])
    yield* seededReview(
      harness,
      "op-9",
      `${harness.dir}/other.md`,
      digestNow(harness.taskFile),
      ["F1", "F2"],
    )
    const refused = (op: string, findingId: string) =>
      refusedUnchanged(
        harness,
        ruled(harness, { settles: [settled(op, findingId)] }),
        Schema.is(TaskFindingNotRecorded),
      )
    yield* refused("op-9", "F2")
    yield* refused("op-9", "F1")
    yield* refused("op-1", "F2")
    yield* refused("op-2", "F1")
    yield* refused("op-1", "F7")
    yield* afterFindings(harness)
    const sessionReview = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(FindingsRecorded)),
    )
    const sessionFinding = yield* Effect.fromOption(
      Arr.head(sessionReview.findings),
    )
    yield* refused(sessionReview.reviewOpId, sessionFinding.id)
    expect(
      (yield* ruled(harness, {
        settles: [settled("op-1", "F1"), settled("op-2", "F2")],
      })).settles,
    ).toEqual(["op-1:F1", "op-2:F2"])
  })

describe("task ruling add's rules", () => {
  it.effect("adds with no session and no recorded worktree", () =>
    withHarness({}, noSessionNoWorktree),
  )
  it.effect(
    "adds with a failing worktree check, a mismatched pin and a hold that is not a restore",
    () =>
      withHarness(
        { worktreePasses: false, installed: "0.0.1 (Claude Code)" },
        unhealthyAllowed,
      ),
  )
  it.effect(
    "adds beside an open session and one awaiting a handoff, leaving its state and line as they were",
    () => withHarness({}, sessionUntouched),
  )
  it.effect("is refused under a held restore, appending nothing", () =>
    withHarness({}, restoreRefuses),
  )
  it.effect(
    "is refused with LockHeld while the lock is held, reading no task file",
    () => withHarness({}, lockHeldFirst),
  )
})

describe("task ruling add's --settles", () => {
  it.effect(
    "records findings of recorded reviews of the path at any digest, each qualified id once",
    () => withHarness({}, settlesRecorded),
  )
  it.effect(
    "refuses another path's review, a finding paired with the wrong review of the path, an unrecorded finding and a session review's op",
    () => withHarness({ repository: true }, settlesRefused),
    repositoryHarnessMillis,
  )
})
