// Dogfood-42 ruling 13: the incomplete marker offers the same recovery
// on a Claude task review even when the usage limit decides its outcome.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { RateLimited, Unclassified } from "../../src/domain/outcomes.ts"
import { Windows } from "../../src/domain/window.ts"
import { oneLineShellWord } from "../../src/format/shell-word.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"
import { AfterResult } from "../../src/program/after-result.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import {
  claudeUsageLimit,
  usageLimitFields,
  usageLimitResult,
} from "../fixtures/clients/claude-usage-limit.ts"
import {
  incompleteReason,
  incompleteWithFindings,
} from "../fixtures/clients/review-incomplete-messages.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { reviewContext } from "./task-review-fixtures.ts"
import { reviewsOf, statusOf } from "./task-status-fixtures.ts"

const limitedWithMarker: ClientScript = {
  ...claudeUsageLimit,
  lines: Arr.map(claudeUsageLimit.lines, (line) =>
    line === usageLimitResult
      ? JSON.stringify({ ...usageLimitFields, result: incompleteWithFindings })
      : line,
  ),
}

const recoveryOf =
  (script: ClientScript, outcome: Unclassified | RateLimited) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      harness.client.enqueue(script)
      const lines: Array<string> = []
      const recorded = yield* Effect.provideService(
        taskReview(reviewContext(harness), {
          taskFile: harness.taskFile,
          includes: [],
          client: Clients.Claude,
        }),
        AfterResult,
        { add: (line) => Effect.sync(() => lines.push(line)) },
      )
      expect(recorded.outcome).toEqual(outcome)
      expect(recorded.findings).toEqual(Option.none())
      expect(recorded.files.draft).toEqual(Option.none())
      const path =
        `${harness.dir}/task-review.${recorded.opId}` +
        ".incomplete-findings.md"
      expect(readFileSync(path, "utf8")).toContain(`## ${recorded.opId}:F1`)
      const report = yield* statusOf(harness)
      expect(lines).toEqual([
        `The reviewer marked task review ${recorded.opId} incomplete: ` +
          `${incompleteReason}. ` +
          `The findings it reported are kept in ${oneLineShellWord(path)}. ` +
          "To complete the review: run the checks the reviewer could not, " +
          "write their results to a file, and run tl task review " +
          `${oneLineShellWord(report.taskPath)} --include <file>.`,
      ])
      expect(reviewsOf(report)).toMatchObject([
        {
          opId: recorded.opId,
          client: Clients.Claude,
          usable: false,
          outcome: recorded.outcome,
          findings: Option.none(),
        },
      ])
      const name = memberName([Unclassified, RateLimited], outcome)
      expect(renderTaskStatus(report)).toContain(
        `review ${recorded.opId} claude ${name} not usable findings none`,
      )
    })

describe("Claude task review recovery", () => {
  it.effect("offers recovery for the incomplete marker", () =>
    withHarness(
      {},
      recoveryOf(claudeReview(incompleteWithFindings), new Unclassified()),
    ),
  )
  it.effect("offers recovery when the usage limit follows the marker", () =>
    withHarness(
      {},
      recoveryOf(
        limitedWithMarker,
        new RateLimited({ windows: [Windows.FiveHour] }),
      ),
    ),
  )
})
