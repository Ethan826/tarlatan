// A back-up over a real repository to an implementation restores its kept
// end tree exactly, keeps an ignored file, moves neither HEAD nor the
// base, and a later launch writes new refs under a fresh opId; one to a
// review restores the tree it was given even when the reviewer changed
// the worktree; `back-up open` restores the open tree, also over the files
// an implementer changed before it crashed (v0.2.0 design, "Back-up", "The
// restore"; dogfood-8c owner rulings 1, 5 to 9).
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Option,
  Order,
  Schema,
  String as Str,
} from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { BackUpToOpen, Intended } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  AwaitingHandoff,
  OpenNoAttempt,
} from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { correct } from "../../src/program/correct.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { git } from "../runtime/git-repo.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  eventsWhere,
  implemented,
  ownerFindings,
  reviewed,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import { opened, refusedFor } from "./session-steps.ts"
import {
  ignoreRules,
  implementedGreeting,
  correctedGreeting,
  backedUpTo,
  launchedAt,
  toAttemptOf,
  keptOf,
  snapshotNow,
  sessionNow,
  greeting,
  refsWritten,
  refsListed,
} from "./back-up-repository-fixtures.ts"
import { restoresCorrection } from "./back-up-repository-fixtures.ts"

const restoresImplementation = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    writeFileSync(`${path}/.gitignore`, ignoreRules)
    yield* afterFindings(harness)
    yield* corrected(harness)
    expect(greeting(harness)).toBe(correctedGreeting)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const kept = yield* keptOf(harness, "end", Option.some(implementation.opId))
    writeFileSync(`${path}/kept.log`, "ignored output\n")
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const result = yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: toAttemptOf(implementation),
    })
    expect(yield* snapshotNow(harness)).toBe(kept.tree)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect(readFileSync(`${path}/.gitignore`, "utf8")).toBe(ignoreRules)
    expect(existsSync(`${path}/stray.txt`)).toBe(false)
    expect(readFileSync(`${path}/kept.log`, "utf8")).toBe("ignored output\n")
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    const state = foldSession(yield* eventsOf(harness)).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({
      opId: implementation.opId,
      session: { opened: { baseRevision: harness.base }, corrections: 0 },
    })
    const relaunch = yield* reviewed(harness)
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.opId)).toEqual(
      Arr.dedupe(Arr.map(intents, (intent) => intent.opId)),
    )
    const listed = yield* refsListed(harness)
    expect(listed).toEqual(Arr.dedupe(listed))
    expect(Arr.filter(listed, Str.includes(`/${relaunch.opId}/`))).toHaveLength(
      2,
    )
    const written = refsWritten(harness.refGitCalls)
    expect(written).toEqual(Arr.dedupe(written))
    expect(Arr.sort(written, Order.String)).toEqual(
      Arr.sort(listed, Order.String),
    )
  })

/**
 * A review asking for changes whose reviewer also rewrites `greeting.txt` while
 * it runs.
 */
const reviewerThatEdits = {
  ...codexFindings.codexReviewFindings,
  alongside: (launch: { readonly cwd: string }) => {
    writeFileSync(
      `${launch.cwd}/greeting.txt`,
      "Changed while it was reviewed.\n",
    )
  },
}

const restoresReviewedTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, reviewerThatEdits)
    const firstReview = yield* launchedAt(harness, Roles.Reviewer, 0)
    const start = yield* keptOf(harness, "start", Option.some(firstReview.opId))
    const end = yield* keptOf(harness, "end", Option.some(firstReview.opId))
    expect(end.tree).not.toBe(start.tree)
    const findingsFile = yield* ownerFindings(harness)
    yield* refusedFor(
      harness,
      correct(harness.context, { findingsFile, waive: false, attest: true }),
      ["TreeChanged"],
    )
    yield* backedUpTo(harness, toAttemptOf(firstReview))
    expect(yield* snapshotNow(harness)).toBe(start.tree)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect(yield* sessionNow(harness)).toMatchObject({
      reviewedTree: Option.some(start.tree),
    })
    const correction = yield* corrected(harness)
    expect(correction.outcome).toEqual(new Success())
  })

const restoresOpenTree = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    writeFileSync(`${path}/draft.txt`, "the owner's draft\n")
    yield* afterImplement(harness)
    expect(greeting(harness)).toBe(implementedGreeting)
    const open = yield* keptOf(harness, "open")
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(yield* snapshotNow(harness)).toBe(open.tree)
    expect(greeting(harness)).toBe("Hello.\n")
    expect(readFileSync(`${path}/draft.txt`, "utf8")).toBe(
      "the owner's draft\n",
    )
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      OpenNoAttempt,
    )
  })

/** The text the crashing implementer leaves half written in `greeting.txt`. */
const halfWrittenGreeting = "Half written.\n"

/**
 * An implementer that rewrites `greeting.txt` and adds a file, then is killed
 * before any result.
 */
const crashAfterEditing = {
  ...claudeCrash,
  alongside: (launch: { readonly cwd: string }) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, halfWrittenGreeting)
    writeFileSync(`${launch.cwd}/scratch.txt`, "left behind\n")
  },
}

const restoresOpenAfterCrash = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    yield* opened(harness)
    const open = yield* keptOf(harness, "open")
    yield* Effect.exit(implemented(harness, crashAfterEditing))
    const crashed = yield* launchedAt(harness, Roles.Implementer, 0)
    const crashedState = foldSession(yield* eventsOf(harness)).state
    expect(crashedState).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: crashed.opId,
      usable: false,
    })
    expect(greeting(harness)).toBe(halfWrittenGreeting)
    expect(yield* snapshotNow(harness)).not.toBe(open.tree)
    const result = yield* backedUpTo(harness, new BackUpToOpen())
    expect(result).toMatchObject({
      _tag: "BackedUp",
      target: new BackUpToOpen(),
    })
    expect(yield* snapshotNow(harness)).toBe(open.tree)
    expect(greeting(harness)).toBe("Hello.\n")
    expect(existsSync(`${path}/scratch.txt`)).toBe(false)
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      OpenNoAttempt,
    )
  })

describe("back-up over a real repository", () => {
  it.effect(
    "to an implementation restores its kept end tree exactly, keeps " +
      "ignored files, moves no HEAD, and a launch writes new refs",
    () => withHarness({ repository: true }, restoresImplementation),
    repositoryHarnessMillis,
  )
  it.effect(
    "to a correction restores its kept end tree, not its start, and awaits " +
      "that correction's handoff",
    () => withHarness({ repository: true }, restoresCorrection),
    repositoryHarnessMillis,
  )
  it.effect(
    "to a review restores the tree it was given though the reviewer " +
      "changed the worktree, and correct then runs",
    () => withHarness({ repository: true }, restoresReviewedTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "to the open restores the open tree and returns to OpenNoAttempt",
    () => withHarness({ repository: true }, restoresOpenTree),
    repositoryHarnessMillis,
  )
  it.effect(
    "to the open from a crashed implement restores the open tree over the " +
      "files the implementer left",
    () => withHarness({ repository: true }, restoresOpenAfterCrash),
    repositoryHarnessMillis,
  )
})
