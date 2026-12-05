// `task review` records intent, launch and record in order, with every field.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { readFileSync, realpathSync } from "node:fs"
import {
  RolloutRecorded,
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  WorktreeClean,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { qualifiedFindingId } from "../../src/domain/findings.ts"
import { ThreadId } from "../../src/domain/ids.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import {
  codexReviewFindings,
  findingsReviewMessage,
} from "../fixtures/clients/codex-review-findings.ts"
import {
  fakePid,
  fakeStartedAt,
  rolloutName,
} from "../fixtures/clients/fake-client.ts"
import {
  eventsOf,
  logBatch,
  published,
  started,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { reviewedTask, taskReviewEvents } from "./task-review-fixtures.ts"
import { digestOf, taskText, includeIn } from "./task-review-main-fixtures.ts"

const recordsInOrder = (harness: Harness) =>
  Effect.gen(function* () {
    const include = includeIn(harness, "design.md", "The design.\n")
    const recorded = yield* reviewedTask(
      harness,
      codexReviewFindings,
      harness.taskFile,
      [include],
    )
    const { opId } = recorded
    const stem = `${harness.dir}/task-review.${opId}`
    expect(harness.trace).toMatchObject([
      published(`task-review.${opId}.task.md`),
      published(`task-review.${opId}.include-1`),
      published(`task-review.${opId}.brief.md`),
      logBatch("TaskReviewIntended", "LauncherRecorded"),
      published(`task-review.${opId}.raw.jsonl.streaming`),
      published(`task-review.${opId}.last-message.txt.streaming`),
      started,
      logBatch("TaskReviewLaunched"),
      published(`task-review.${opId}.raw.jsonl`),
      published(`task-review.${opId}.last-message.txt`),
      published(`task-review.${opId}.handoff.md`),
      published(`task-review.${opId}.findings-draft.md`),
      published(`task-review.${opId}.rollout.jsonl`),
      logBatch("TaskReviewRecorded", "StepCostRecorded"),
    ])
    const sourcePath =
      `${codexHomePaths(harness.dir).sessions}/2026/11/29/` +
      rolloutName(codexThreadId)
    expect(yield* taskReviewEvents(harness)).toEqual([
      new TaskReviewIntended({
        opId,
        taskPath: realpathSync(harness.taskFile),
        taskCopy: `${stem}.task.md`,
        taskSha256: digestOf(`${stem}.task.md`),
        includes: [
          {
            source: realpathSync(include),
            copy: `${stem}.include-1`,
            sha256: digestOf(`${stem}.include-1`),
          },
        ],
        headRevision: harness.base,
        worktree: new WorktreeClean(),
        client: Clients.Codex,
        brief: {
          path: `${stem}.brief.md`,
          sha256: digestOf(`${stem}.brief.md`),
        },
      }),
      new TaskReviewLaunched({
        opId,
        pgid: fakePid,
        leaderStartedAt: Option.some(fakeStartedAt),
      }),
      new TaskReviewRecorded({
        opId,
        outcome: new ChangesRequested(),
        findings: Option.some([
          {
            id: "F1",
            severity: "major",
            file: Option.some("greeting.txt"),
            summary: "The greeting lacks a name.",
          },
        ]),
        rollout: new RolloutRecorded({
          threadId: ThreadId.make(codexThreadId),
          sourcePath,
          rolloutPath: `${stem}.rollout.jsonl`,
          rolloutSha256: digestOf(`${stem}.rollout.jsonl`),
        }),
        files: {
          raw: {
            path: `${stem}.raw.jsonl`,
            sha256: digestOf(`${stem}.raw.jsonl`),
          },
          handoff: {
            path: `${stem}.handoff.md`,
            sha256: digestOf(`${stem}.handoff.md`),
          },
          lastMessage: {
            path: `${stem}.last-message.txt`,
            sha256: digestOf(`${stem}.last-message.txt`),
          },
          draft: Option.some({
            path: `${stem}.findings-draft.md`,
            sha256: digestOf(`${stem}.findings-draft.md`),
          }),
        },
      }),
    ])
    expect(Option.some(recorded)).toEqual(
      Arr.last(Arr.dropRight(yield* eventsOf(harness), 1)),
    )
    expect(readFileSync(`${stem}.task.md`, "utf8")).toBe(taskText)
    expect(readFileSync(`${stem}.handoff.md`, "utf8")).toBe(
      findingsReviewMessage,
    )
    expect(readFileSync(`${stem}.findings-draft.md`, "utf8")).toContain(
      qualifiedFindingId(opId, "F1"),
    )
    const brief = readFileSync(`${stem}.brief.md`, "utf8")
    expect(brief).toContain(`## Task\n\n${taskText}\n\n## Include files`)
    expect(brief).toContain(`- ${JSON.stringify(`${stem}.include-1`)}`)
    expect(brief).not.toContain(include)
    expect(Arr.last(harness.client.launches[0]?.argv ?? [])).toEqual(
      Option.some(brief),
    )
    expect(harness.client.launches[0]?.cwd).toBe(harness.worktree.path)
    expect(harness.client.launches[0]?.env.CODEX_HOME).toBe(
      codexHomePaths(harness.dir).codexHome,
    )
  })

describe("task review", () => {
  it.effect(
    "records intent, launch and record in order, with every field, the " +
      "draft and the brief",
    () => withHarness({}, recordsInOrder),
  )
})
