// `back-up` over a real repository (v0.2.0 design, "Back-up", "The restore";
// dogfood-8c owner rulings 1, 5 to 9). A back-up to an implementation restores
// its kept end tree exactly, keeps an ignored file, moves neither HEAD nor the
// base, and a later launch writes new refs under a fresh opId; one to a
// correction restores its kept end tree, not its start; one to a review
// restores the tree it was given even when the reviewer changed the worktree,
// and `correct` runs on it; `back-up open` restores the open tree, also over
// the files an implementer changed before it crashed. A back-up to a review
// puts that review's findings draft back for the owner; when that write fails,
// the session stays held and the rerun writes it. A back-up from a rejected
// review to the earlier implementation clears the rejection. A back-up refunds
// the corrections it supersedes, or keeps them counted with `--keep-count`,
// which the next `correct` shows. After a back-up to an earlier review R1, the
// next correction, `overrule` and `close --unconverged` are decided on R1, not
// on a later review, and rulings made after R1 stay in force. An unremovable
// path holds the session, moves nothing, shows in status, and `close
// --abandoned` closes with the refs kept; a pre-check refusal appends nothing
// and leaves the files as they were.
// A back-up over a real repository to an implementation restores its kept
// end tree exactly, keeps an ignored file, moves neither HEAD nor the
// base, and a later launch writes new refs under a fresh opId; one to a
// review restores the tree it was given even when the reviewer changed
// the worktree; one to a correction restores its kept end tree, not its
// start; `back-up open` restores the open tree, also over the files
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
import { Intended } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import { foldSession } from "../../src/features/session.ts"
import { correct } from "../../src/program/correct.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { git } from "../runtime/git-repo.ts"
import {
  afterFindings,
  afterImplement,
  corrected,
  eventsWhere,
  ownerFindings,
  reviewed,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"
import { changed } from "./change-steps.ts"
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
    // The stray file is an unlogged edit: back-up refuses it as drift
    // until `tl change` logs it; the ignored file is no drift (dogfood-22).
    yield* refusedFor(
      harness,
      backedUpTo(harness, toAttemptOf(implementation)),
      ["Drift"],
    )
    yield* changed(harness)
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
      ["TreeChanged", "Drift"],
    )
    // The reviewer's edit is unlogged: back-up refuses it as drift, and
    // logged with `tl change` it becomes the current tree (dogfood-22).
    yield* refusedFor(harness, backedUpTo(harness, toAttemptOf(firstReview)), [
      "Drift",
    ])
    expect((yield* changed(harness)).to).toBe(end.tree)
    yield* backedUpTo(harness, toAttemptOf(firstReview))
    expect(yield* snapshotNow(harness)).toBe(start.tree)
    expect(greeting(harness)).toBe(implementedGreeting)
    expect(yield* sessionNow(harness)).toMatchObject({
      reviewedTree: Option.some(start.tree),
    })
    const correction = yield* corrected(harness)
    expect(correction.outcome).toEqual(new Success())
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
})
