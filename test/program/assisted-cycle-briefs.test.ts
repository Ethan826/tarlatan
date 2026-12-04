// In one assisted cycle (plan "Slice A2", assisted-cycle) each brief is
// built from recorded inputs only.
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
import {
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import {
  text,
  first,
  cycle,
  reviewArgv,
  lastMessageOf,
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
      }),
    ])
  })

describe("the assisted cycle with fake clients over a real repository", () => {
  it.effect(
    "gives each client a brief built only from recorded inputs",
    () => withHarness({ repository: true }, recordedBriefs),
    repositoryHarnessMillis,
  )
})
