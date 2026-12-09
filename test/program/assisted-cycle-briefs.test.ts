// In one assisted cycle (plan "Slice A2", assisted-cycle) each brief is
// built from recorded inputs only.
// Split from assisted-cycle.test.ts; its full header is in
// assisted-cycle-batches.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import {
  ReportRecorded,
  SessionOpened,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import { claudeEditingArgv } from "../../src/domain/profiles.ts"
import { Roles } from "../../src/domain/roles.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { eventsWhere, findingsFileOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  text,
  first,
  cycle,
  reviewArgv,
  lastMessageOf,
  permissionsOf,
} from "./assisted-cycle-fixtures.ts"

const recordedBriefs = (harness: Harness) =>
  Effect.gen(function* () {
    yield* cycle(harness)
    const launches = harness.client.launches.map((launch) => launch.argv)
    const opening = yield* first(
      yield* eventsWhere(harness, Schema.is(SessionOpened)),
    )
    const task = text(opening.taskPath)
    const [implementReport, firstReviewReport, correctReport] =
      yield* eventsWhere(harness, Schema.is(ReportRecorded))
    const [firstTree, secondTree] = (yield* eventsWhere(
      harness,
      Schema.is(SnapshotTaken),
    )).map((taken) => taken.tree)
    const settingsFile = `${harness.dir}/claude-settings.json`
    const base = opening.baseRevision
    expect(text(implementReport?.handoffPath ?? "")).toBe("Wrote the greeting.")
    expect(text(correctReport?.handoffPath ?? "")).toBe("Named Ada.")
    expect(text(firstReviewReport?.handoffPath ?? "")).toBe(
      codexFindings.findingsReviewMessage,
    )
    expect(firstReviewReport?.role).toBe(Roles.Reviewer)
    const findingsFile = text(findingsFileOf(harness))
    expect(launches).toEqual([
      claudeEditingArgv({
        brief: implementBrief({ task, rulings: [], checkCommands: [] }),
        settingsFile,
      }),
      reviewArgv({
        task,
        base,
        tree: firstTree ?? base,
        handoff: "Wrote the greeting.",
        lastMessageFile: lastMessageOf(harness, 1),
        permissions: permissionsOf(harness, 1),
      }),
      claudeEditingArgv({
        brief: correctBrief({
          task,
          rulings: [],
          findingsFile,
          priorHandoff: "Wrote the greeting.",
          tree: firstTree ?? base,
          checkCommands: [],
        }),
        settingsFile,
      }),
      reviewArgv({
        task,
        base,
        tree: secondTree ?? base,
        handoff: "Named Ada.",
        lastMessageFile: lastMessageOf(harness, 3),
        permissions: permissionsOf(harness, 3),
      }),
    ])
  })

// Owner ruling (2026-11-20, R06 follow-up): each cycle test runs a whole
// cycle on a real repository, so it gets a named, provisional budget, the
// value of `endToEndMillis` (production-harness-clients.ts). The focused
// review saw the first test take 5,053 ms under Vitest's 5,000 ms default
// while docs and check ran beside the suite. Investigate if a run comes close
// to this limit. Since dogfood-6e (owner ruling of 2026-11-27) that
// budget is the repository harness's `repositoryHarnessMillis`, the same
// 60,000 ms, which every test over a real repository harness uses.
describe("the assisted cycle with fake clients over a real repository", () => {
  it.effect(
    "gives each client a brief built only from recorded inputs",
    () => withHarness({ repository: true }, recordedBriefs),
    repositoryHarnessMillis,
  )
})
