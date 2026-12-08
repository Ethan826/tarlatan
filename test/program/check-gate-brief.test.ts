// "Checks on this tree" in the briefs Program publishes (dogfood-27 rulings
// 5 and 6): a whole review's brief holds the section after the logged
// changes and before the handoff, with the output's tail from the file the
// check published, read once; a since-last review's brief and the owed
// gate review's brief hold it too, the gate review needing no new check on
// the same tree; a task review's brief, with a check standing, holds none.
// Counterexamples: a tail re-read per line or per brief; a section in the
// task review.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { checkLead } from "../../src/format/brief-checks.ts"
import { review } from "../../src/program/review.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { checkPassed, editLogged, withChecks } from "./check-gate-steps.ts"
import {
  checkPrinting,
  countingReads,
  lastOutput,
  outputPath,
} from "./check-gate-output-fixtures.ts"
import { claudeSinceLast, reviewedWith } from "./gate-steps.ts"
import { afterImplement, corrected, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { reviewedTask } from "./task-review-fixtures.ts"

/** The section's head for the one command the gate tests configure. */
const sectionHead =
  `## Checks on this tree\n\n${checkLead}\n\n` +
  'Command: "test"\nArgv: ["true"]\nEnding: Exited(0)\nDuration: '

/** The brief of the reviewer's launch at `index`. */
const reviewBriefAt = (harness: Harness, index: number) =>
  Effect.flatMap(launchedAt(harness, Roles.Reviewer, index), (intent) =>
    briefOf(harness, intent),
  )

const wholeReviewBrief = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* checkPrinting(harness, "built\n")
    const entry = yield* lastOutput(harness)
    const reads = new Map<string, number>()
    harness.client.enqueue(codexReviewClean)
    yield* review(countingReads(harness.context, reads), {
      waive: true,
      attest: true,
    })
    const brief = yield* reviewBriefAt(harness, 0)
    expect(brief).toContain(sectionHead)
    expect(brief).toContain(" ms\n\nOutput:\n\n```text\nbuilt\n```\n\n")
    const at = (heading: string) => brief.indexOf(`## ${heading}`)
    expect(at("Logged changes since the last review")).toBeGreaterThan(0)
    expect(at("Checks on this tree")).toBeGreaterThan(
      at("Logged changes since the last review"),
    )
    expect(at("Handoff from the previous step")).toBeGreaterThan(
      at("Checks on this tree"),
    )
    expect(reads.get(outputPath(entry))).toBe(1)
  })

const sinceLastAndGateBriefs = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    yield* checkPassed(harness)
    yield* reviewedWith(harness, claudeSinceLast, claudeReviewClean)
    yield* reviewed(harness, codexReviewClean)
    expect(yield* reviewBriefAt(harness, 1)).toContain(sectionHead)
    expect(yield* reviewBriefAt(harness, 2)).toContain(sectionHead)
  })

const taskReviewWithout = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewedTask(harness, codexReviewClean)
    const launch = yield* Effect.fromOption(Arr.last(harness.client.launches))
    expect(launch.argv.join("\n")).not.toContain("Checks on this tree")
  })

describe("Checks on this tree through Program (dogfood-27 ruling 5)", () => {
  it.effect(
    "holds the section in a whole review's brief, each file read once",
    () => withHarness({ repository: true }, wholeReviewBrief),
    repositoryHarnessMillis,
  )
  it.effect(
    "holds it in a since-last brief and in the owed gate review's",
    () => withHarness({ repository: true }, sinceLastAndGateBriefs),
    repositoryHarnessMillis,
  )
  it.effect(
    "holds none in a task review's brief",
    () => withHarness({ repository: true }, taskReviewWithout),
    repositoryHarnessMillis,
  )
})
