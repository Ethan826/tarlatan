// The launch protocol for `implement` (plan "Write protocol", steps 1 and
// 3 to 8, and "Slice A1", attempt-protocol): the exact order of writes
// with a fake client, then every case of the waiver step under refusing
// pacing. Real log, ledger and lock; no real client.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Finished, ReportRecorded } from "../../src/domain/events.ts"
import { Grant } from "../../src/domain/ledger-rows.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { claudeEditingArgv } from "../../src/domain/profiles.ts"
import { Roles } from "../../src/domain/roles.ts"
import { implementBrief } from "../../src/format/brief.ts"
import { implement } from "../../src/program/implement.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  eventsOf,
  ledgerRows,
  logBatch,
  published,
  rowsOf,
  started,
  withHarness,
} from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { head } from "./session-harness-constants.ts"
import { fakeKeptTree } from "./session-harness-fakes.ts"
import { intendedOf, opened } from "./session-steps.ts"

const exactSequence = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implement(harness.context, { waive: false })
    expect(recorded.outcome).toEqual(new Success())
    expect(harness.trace).toMatchObject([
      ledgerRows("Grant"),
      published("brief.md"),
      logBatch("Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"),
      started,
      logBatch("Launched"),
      published("raw.jsonl"),
      published("handoff.md"),
      logBatch(
        "Finished",
        "ReportRecorded",
        "StepCostRecorded",
        "SnapshotKept",
      ),
      ledgerRows("Charged"),
    ])
    const [intent] = yield* intendedOf(harness)
    expect(harness.keeperCalls).toMatchObject([
      {
        kind: "takeAndKeep",
        request: { point: { _tag: "KeptAtOpen" }, base: head },
      },
      {
        kind: "keep",
        tree: fakeKeptTree,
        request: {
          point: { _tag: "KeptAtStart", opId: intent?.opId },
          base: head,
        },
      },
      {
        kind: "takeAndKeep",
        request: {
          point: { _tag: "KeptAtEnd", opId: intent?.opId },
          base: head,
        },
      },
    ])
    expect(intent).toMatchObject({
      step: { role: Roles.Implementer, round: 0 },
      baseRevision: head,
      client: Clients.Claude,
      waiverId: Option.none(),
    })
    const grants = Arr.filter(yield* rowsOf(harness), Schema.is(Grant))
    expect(Arr.map(grants, (grant) => grant.grantId)).toEqual([intent?.grantId])
  })

const launchesWithProfile = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const [launch] = harness.client.launches
    const settingsFile = `${harness.dir}/claude-settings.json`
    expect(launch?.argv).toEqual(
      claudeEditingArgv({
        brief: implementBrief({
          task: "Add a greeting.\n",
          rulings: [],
          checkCommands: [],
        }),
        settingsFile,
      }),
    )
    expect(launch?.cwd).toBe(harness.worktree.path)
    expect(launch?.env).toEqual({ PATH: "/usr/bin", HOME: "/home/owner" })
    expect(harness.shown).toEqual(claudeSuccess.lines)
  })

const recordsReportFiles = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const events = yield* eventsOf(harness)
    const [report] = Arr.filter(events, Schema.is(ReportRecorded))
    const [finish] = Arr.filter(events, Schema.is(Finished))
    expect(finish?.outcome).toEqual(new Success())
    expect(report?.role).toBe(Roles.Implementer)
    expect(sha256Of(readFileSync(report?.rawPath ?? ""))).toBe(
      report?.rawSha256,
    )
    expect(sha256Of(readFileSync(report?.handoffPath ?? ""))).toBe(
      report?.handoffSha256,
    )
    expect(readFileSync(report?.rawPath ?? "", "utf8")).toContain(
      '"subtype": "success"',
    )
    expect(readFileSync(report?.handoffPath ?? "", "utf8")).toBe("Done.")
  })

describe("implement: the write protocol", () => {
  it.effect(
    "settles, grants, appends I, launches, appends L, publishes, appends " +
      "F, settles",
    () => withHarness({}, exactSequence),
  )
  it.effect(
    "launches the editing profile in the worktree without GIT_* variables",
    () => withHarness({}, launchesWithProfile),
  )
  it.effect("records report files whose hashes match", () =>
    withHarness({}, recordsReportFiles),
  )
})
