// `task status` quotes each settled id, so one id holding a space differs from
// two ids.
// Split from task-status-rulings.test.ts; its full header is in
// task-status-rulings-listed.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { taskStatusOf } from "../../src/program/task-status.ts"
import { ruling } from "../features/task-ruling-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append } from "./session-steps.ts"
import { statusContext } from "./task-review-fixtures.ts"
import { resolved } from "./task-ruling-fixtures.ts"

/**
 * Finding F2: a ruling settling the one id `op-1:F1 op-2:F2` (finding
 * `F1 op-2:F2` of review `op-1`) and one settling `op-1:F1` and `op-2:F2`
 * render distinct settles lines, each id a JSON string.
 */
const settledIdsBounded = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    yield* append(harness, [
      ruling({
        id: 1,
        path,
        settles: ["op-1:F1 op-2:F2"],
        text: "One id with a space.",
      }),
      ruling({
        id: 2,
        path,
        settles: ["op-1:F1", "op-2:F2"],
        text: "Two ids.",
      }),
    ])
    const text = renderTaskStatus(
      yield* taskStatusOf(statusContext(harness), path),
    )
    expect(text).toContain(
      '  settles: "op-1:F1 op-2:F2"\n  text: One id with a space.',
    )
    expect(text).toContain('  settles: "op-1:F1", "op-2:F2"\n  text: Two ids.')
  })

describe("task status's task rulings", () => {
  it.effect(
    "quotes each settled id, so one id holding a space differs from two ids",
    () => withHarness({}, settledIdsBounded),
  )
})
