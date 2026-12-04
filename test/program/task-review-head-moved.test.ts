// A task review's observation of the worktree, through the Program over
// the session harness with a fake git and a fake entry reader
// (dogfood-18a rulings 2 and 3): HEAD is read again after the
// observation's last read, and a HEAD that moved, a `rev-parse` that
// fails or prints something other than a revision, and an untracked entry
// that cannot be read or is gone each refuse the review before anything
// is published, appended or launched. The diff names the revision the
// worktree check returned, not the worktree's creation base.

// A task review's observation of the worktree, through the Program over
// the session harness with a fake git and a fake entry reader
// (dogfood-18a rulings 2 and 3): HEAD is read again after the
// observation's last read, and a HEAD that moved (after the last untracked
// entry, the listing of a dirty worktree or the status of a clean one), a
// `rev-parse` that fails or prints something other than a revision each
// refuse the review before anything is published, appended or launched.
import { describe, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { WorktreeHeadMoved } from "../../src/domain/task-review.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../../src/domain/worktree-errors.ts"
import { decodeRevParseRevision } from "../../src/format/rev-parse.ts"
import { readUncommittedWith } from "../../src/program/worktree-uncommitted.ts"
import { headCheckArgs } from "../../src/program/uncommitted-args.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  dirtyStatus,
  type FakeAnswer,
  fakeEntries,
  fakeGit,
  headAnswer,
  printed,
} from "./fake-observation.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { refusedBefore, reviewedTask } from "./task-review-fixtures.ts"
import { home, plain } from "./task-review-observation-fixtures.ts"

const movedHead = Revision.make("f".repeat(40))

/**
 * The answer of `rev-parse`: the harness's checked HEAD until `moved()` holds,
 * then {@link movedHead}.
 */
const headUntil = (harness: Harness, moved: () => boolean) => (): FakeAnswer =>
  headAnswer(moved() ? movedHead : harness.base)

/**
 * Whether `error` is the HEAD move from the harness's checked HEAD to
 * {@link movedHead}.
 */
const movedFrom = (harness: Harness) => (error: unknown) =>
  Schema.is(WorktreeHeadMoved)(error) &&
  error.recorded === harness.base &&
  error.now === movedHead

const movedAfterLastEntry = (harness: Harness) => {
  const entries = fakeEntries({
    "a.txt": plain("A.\n"),
    "b.txt": plain("B.\n"),
  })
  const git = fakeGit({
    status: dirtyStatus,
    diff: new Uint8Array(),
    untracked: "a.txt\u0000b.txt\u0000",
    head: headUntil(harness, () => entries.read.length >= 2),
  })
  const read = readUncommittedWith(
    git.start,
    git.startBytes,
    entries.readEntry,
  )(home)
  return refusedBefore(
    harness,
    reviewedTask(harness, codexReviewClean, harness.taskFile, [], read),
    movedFrom(harness),
  )
}

/** Whether the fake git has run a command holding `word`. */
const ran = (
  invocations: ReturnType<typeof fakeGit>["invocations"],
  word: string,
) => invocations.some((invocation) => invocation.args.includes(word))

const movedAfterListing = (harness: Harness) => {
  const holder: { git: Option.Option<ReturnType<typeof fakeGit>> } = {
    git: Option.none(),
  }
  const moved = () =>
    Option.exists(holder.git, (git) => ran(git.invocations, "ls-files"))
  const git = fakeGit({
    status: dirtyStatus,
    diff: new Uint8Array(),
    untracked: "",
    head: headUntil(harness, moved),
  })
  holder.git = Option.some(git)
  const read = readUncommittedWith(
    git.start,
    git.startBytes,
    fakeEntries({}).readEntry,
  )(home)
  return refusedBefore(
    harness,
    reviewedTask(harness, codexReviewClean, harness.taskFile, [], read),
    movedFrom(harness),
  )
}

const movedAfterStatus = (harness: Harness) => {
  const holder: { git: Option.Option<ReturnType<typeof fakeGit>> } = {
    git: Option.none(),
  }
  const moved = () =>
    Option.exists(holder.git, (git) => ran(git.invocations, "status"))
  const git = fakeGit({
    status: "",
    diff: new Uint8Array(),
    untracked: "",
    head: headUntil(harness, moved),
  })
  holder.git = Option.some(git)
  const read = readUncommittedWith(
    git.start,
    git.startBytes,
    fakeEntries({}).readEntry,
  )(home)
  return refusedBefore(
    harness,
    reviewedTask(harness, codexReviewClean, harness.taskFile, [], read),
    movedFrom(harness),
  )
}

/**
 * A review over a clean fake worktree whose `rev-parse` answers `answer`,
 * refused as `guard` says.
 */
const headReadRefused =
  (answer: FakeAnswer, guard: (error: unknown) => boolean) =>
  (harness: Harness) => {
    const git = fakeGit({
      status: "",
      diff: new Uint8Array(),
      untracked: "",
      head: () => answer,
    })
    const read = readUncommittedWith(
      git.start,
      git.startBytes,
      fakeEntries({}).readEntry,
    )(home)
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [], read),
      guard,
    )
  }

const failedRevParse: FakeAnswer = {
  exitCode: 128,
  stdout: new Uint8Array(),
  stderr: "fatal: no HEAD\n",
}

const isFailedRevParse = (error: unknown) =>
  Schema.is(GitCommandFailed)(error) &&
  error.stderr === "fatal: no HEAD\n" &&
  Option.getOrUndefined(error.exitCode) === 128 &&
  error.args.join(" ") === headCheckArgs.join(" ")

/** The decoder's own message for the line `not a revision`. */
const undecodableReason = Result.match(
  decodeRevParseRevision("not a revision\n"),
  {
    onFailure: (issue) => issue.message,
    onSuccess: () => "",
  },
)

const isUndecodableHead = (error: unknown) =>
  Schema.is(GitOutputUndecodable)(error) &&
  error.reason === undecodableReason &&
  undecodableReason !== "" &&
  error.args.join(" ") === headCheckArgs.join(" ")

describe("task review reads HEAD again after its observation", () => {
  it.effect(
    "refuses when HEAD moves after the second of two untracked entries",
    () => withHarness({}, movedAfterLastEntry),
  )
  it.effect(
    "refuses when HEAD moves after the listing of a dirty worktree with " +
      "no untracked entry",
    () => withHarness({}, movedAfterListing),
  )
  it.effect(
    "refuses when HEAD moves after the status of a clean worktree",
    () => withHarness({}, movedAfterStatus),
  )
  it.effect("refuses with GitCommandFailed when rev-parse exits non-zero", () =>
    withHarness({}, headReadRefused(failedRevParse, isFailedRevParse)),
  )
  it.effect(
    "refuses with GitOutputUndecodable when rev-parse prints no revision",
    () =>
      withHarness(
        {},
        headReadRefused(printed("not a revision\n"), isUndecodableHead),
      ),
  )
})
