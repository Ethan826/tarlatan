import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Formatter, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  TaskReviewIntended,
  TaskReviewRecorded,
} from "../../src/domain/events.ts"
import { pathCases } from "../format/task-review-path-fixtures.ts"
import { plantedCodexLogin } from "../program/codex-home-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { withHome } from "../program/production-harness-home.ts"
import {
  type Layout,
  withLayout,
} from "../program/production-harness-layout.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import { succeeded } from "../program/production-harness-run.ts"

const reviewWithPaths = (task: string, paths: string) => (layout: Layout) =>
  Effect.gen(function* () {
    yield* succeeded(layout, ["worktree", "create"])
    plantedCodexLogin(layout.state)
    // The path under the worktree expands from tl's HOME, but
    // would be outside from the Codex reviewer's temporary HOME.
    writeFileSync(layout.taskFile, task + " ~/../supervisor/missing.ts")
    const before = yield* loggedEvents(layout)
    const run = yield* succeeded(
      layout,
      ["task", "review", layout.taskFile],
      withHome(layout),
    )
    const added = Arr.drop(yield* loggedEvents(layout), before.length)
    expect(added).toMatchObject([
      { _tag: "TaskReviewIntended" },
      { _tag: "LauncherRecorded" },
      { _tag: "TaskReviewLaunched" },
      { _tag: "TaskReviewRecorded" },
      { _tag: "StepCostRecorded" },
    ])
    const intent = yield* Effect.fromOption(
      Arr.findFirst(added, Schema.is(TaskReviewIntended)),
    )
    expect(readFileSync(intent.brief.path, "utf8")).toContain(
      paths + "\n\n## Questions",
    )
    const record = yield* Effect.fromOption(
      Arr.findFirst(added, Schema.is(TaskReviewRecorded)),
    )
    const encoded = yield* Schema.encodeEffect(TaskReviewRecorded)(record)
    expect(run.out).toEqual([Formatter.formatJson(encoded, { space: 2 })])
    expect(run.err).toEqual([`{"_tag":"Launching","opId":"${record.opId}"}`])
  })

describe("task review paths through the CLI", () => {
  for (const { task, paths } of pathCases) {
    it.effect(
      `keeps the recorded events and command output for ${task}`,
      () => withLayout(reviewWithPaths(task, paths)),
      endToEndMillis,
    )
  }
})
