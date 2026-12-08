// The end-of-step check wired into batch F (Codex editing design,
// "Protected names at any depth"; owner, D2 of 2026-12-07), for Claude's
// implement and correct, over a real repository: an attempt that creates
// a protected name in a new directory, which Claude's sandbox does not
// deny below the top level, is recorded `ProtectedPathChanged` and the
// session goes on only by `back-up`; a near miss stays `Success`; a review
// that edits the worktree is not judged by it; and a changed-path read that
// fails makes the attempt `Unclassified`, never `Success`.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { Finished } from "../../src/domain/events.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import {
  ProtectedPathChanged,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { review } from "../../src/program/review.ts"
import {
  ChangedPathsUnread,
  CommandRefused,
} from "../../src/program/session-errors.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  implemented,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { failsWith, opened } from "./session-steps.ts"

/** Makes each directory above the relative `file` under `root`. */
const madeParents = (root: string, file: string) => {
  const parts = file.split("/").slice(0, -1)
  parts.reduce((above, part) => {
    const directory = `${above}/${part}`
    if (!existsSync(directory)) mkdirSync(directory)
    return directory
  }, root)
}

/** A clean Claude run that writes each of `files`, making its directory. */
const writing = (files: ReadonlyArray<string>): ClientScript => ({
  ...claudeSuccess,
  alongside: (launch) => {
    Arr.forEach(files, (file) => {
      madeParents(launch.cwd, file)
      writeFileSync(`${launch.cwd}/${file}`, "Planted.\n")
    })
  },
})

/** The outcome of every `Finished` in the log, in order. */
const finishedOutcomes = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Arr.map(Arr.filter(events, Schema.is(Finished)), (event) => event.outcome),
  )

const implementPlantsNested = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implemented(
      harness,
      writing(["pkg/AGENTS.md", "src/ok.ts"]),
    )
    const planted = new ProtectedPathChanged({ paths: ["pkg/AGENTS.md"] })
    expect(recorded.outcome).toEqual(planted)
    expect(yield* finishedOutcomes(harness)).toEqual([planted])
    harness.client.enqueue(codexFindings.codexReviewFindings)
    failsWith(
      yield* Effect.exit(
        review(harness.context, { waive: true, attest: true }),
      ),
      Schema.is(CommandRefused),
    )
  })

const correctPlantsSkill = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const recorded = yield* corrected(
      harness,
      writing(["Sub/.Claude/skills/s/SKILL.md"]),
    )
    expect(recorded.outcome).toEqual(
      new ProtectedPathChanged({ paths: ["Sub/.Claude/skills/s/SKILL.md"] }),
    )
  })

const nearMissPasses = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implemented(
      harness,
      writing(["docs/AGENTS.md.bak", ".claudex/x", "src/agentsmd.ts"]),
    )
    expect(recorded.outcome).toEqual(new Success())
  })

/** Ignores `pkg/` in the worktree, with `pkg/Agents.md` already there. */
const ignoringPkg = (harness: Harness) =>
  Effect.sync(() => {
    const root = harness.worktree.path
    writeFileSync(`${root}/.gitignore`, "pkg/\n")
    mkdirSync(`${root}/pkg`)
    writeFileSync(`${root}/pkg/Agents.md`, "Before.\n")
  })

const ignoredPlanted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* ignoringPkg(harness)
    yield* opened(harness)
    const recorded = yield* implemented(
      harness,
      writing(["pkg/deep/.Claude/settings.json", "pkg/ok.ts"]),
    )
    expect(recorded.outcome).toEqual(
      new ProtectedPathChanged({ paths: ["pkg/deep/.Claude/settings.json"] }),
    )
  })

const ignoredChanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* ignoringPkg(harness)
    yield* opened(harness)
    const recorded = yield* implemented(harness, writing(["pkg/Agents.md"]))
    expect(recorded.outcome).toEqual(
      new ProtectedPathChanged({ paths: ["pkg/Agents.md"] }),
    )
  })

const ignoredUnchanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* ignoringPkg(harness)
    yield* opened(harness)
    const recorded = yield* implemented(harness, writing(["pkg/ok.ts"]))
    expect(recorded.outcome).toEqual(new Success())
  })

const reviewNotJudged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, {
      ...codexReviewClean,
      alongside: (launch) => {
        mkdirSync(`${launch.cwd}/pkg`)
        writeFileSync(`${launch.cwd}/pkg/AGENTS.md`, "Planted.\n")
      },
    })
    expect(recorded.outcome).toEqual(new Success())
  })

const unreadIsUnclassified = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.snapshotScript.pathChangesFail = Option.some(
      new GitCommandFailed({
        args: ["diff-tree"],
        exitCode: Option.some(128),
        stderr: "fatal: bad object",
      }),
    )
    const recorded = yield* implemented(harness, claudeSuccess)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(yield* finishedOutcomes(harness)).toEqual([new Unclassified()])
  })

const ignoredUnreadIsUnclassified = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.snapshotScript.ignoredFail = Option.some(
      new ChangedPathsUnread({ reason: "fatal: index file corrupt" }),
    )
    const recorded = yield* implemented(harness, claudeSuccess)
    expect(recorded.outcome).toEqual(new Unclassified())
  })

describe("the end-of-step protected-path check (D2)", () => {
  it.effect(
    "makes an implement that plants pkg/AGENTS.md unusable",
    () => withHarness({ repository: true }, implementPlantsNested),
    repositoryHarnessMillis,
  )
  it.effect(
    "makes a correction that plants a skill under .claude unusable, " +
      "whatever the letter case",
    () => withHarness({ repository: true }, correctPlantsSkill),
    repositoryHarnessMillis,
  )
  it.effect(
    "leaves a near miss of a protected name Success",
    () => withHarness({ repository: true }, nearMissPasses),
    repositoryHarnessMillis,
  )
  it.effect(
    "makes an implement that plants an ignored nested .claude unusable",
    () => withHarness({ repository: true }, ignoredPlanted),
    repositoryHarnessMillis,
  )
  it.effect(
    "makes an implement that changes an ignored AGENTS.md unusable",
    () => withHarness({ repository: true }, ignoredChanged),
    repositoryHarnessMillis,
  )
  it.effect(
    "leaves an implement Success when an ignored AGENTS.md is unchanged",
    () => withHarness({ repository: true }, ignoredUnchanged),
    repositoryHarnessMillis,
  )
  it.effect(
    "does not judge a review that edits the worktree",
    () => withHarness({ repository: true }, reviewNotJudged),
    repositoryHarnessMillis,
  )
  it.effect("makes an attempt whose paths cannot be read Unclassified", () =>
    withHarness({}, unreadIsUnclassified),
  )
  it.effect(
    "makes an attempt whose ignored protected paths cannot be read " +
      "Unclassified",
    () => withHarness({}, ignoredUnreadIsUnclassified),
  )
})
