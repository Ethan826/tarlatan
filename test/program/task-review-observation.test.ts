// A task review's observation of the worktree, through the Program over
// the session harness with a fake git and a fake entry reader
// (dogfood-18a rulings 2 and 3): HEAD is read again after the
// observation's last read, and a HEAD that moved, a `rev-parse` that
// fails or prints something other than a revision, and an untracked entry
// that cannot be read or is gone each refuse the review before anything
// is published, appended or launched. The diff names the revision the
// worktree check returned, not the worktree's creation base.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { readFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import {
  TaskReviewIntended,
  WorktreeUncommitted,
} from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import {
  UncommittedEntryUnreadable,
  WorktreeHeadMoved,
} from "../../src/domain/task-review.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../../src/domain/worktree.ts"
import { decodeRevParseRevision } from "../../src/format/rev-parse.ts"
import {
  headCheckArgs,
  readUncommittedWith,
} from "../../src/program/worktree-uncommitted.ts"
import { taskReview } from "../../src/program/task-review.ts"
import {
  EntryAbsent,
  EntryUnreadable,
  RegularRead,
} from "../../src/runtime/worktree-entries.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  dirtyStatus,
  type FakeAnswer,
  fakeEntries,
  fakeGit,
  headAnswer,
  ownArgs,
  printed,
} from "./fake-observation.ts"
import { eventsOf, type Harness, withHarness } from "./session-harness.ts"
import {
  refusedBefore,
  reviewContext,
  reviewedTask,
} from "./task-review-fixtures.ts"

const home = "/tmp/empty-git-home"
const movedHead = Revision.make("f".repeat(40))

const encoder = new TextEncoder()

/** An untracked regular file's reading. */
const plain = (text: string) =>
  new RegularRead({ bytes: encoder.encode(text), executable: false })

/** The answer of `rev-parse`: the harness's checked HEAD until `moved()` holds, then {@link movedHead}. */
const headUntil = (harness: Harness, moved: () => boolean) => (): FakeAnswer =>
  headAnswer(moved() ? movedHead : harness.base)

/** Whether `error` is the HEAD move from the harness's checked HEAD to {@link movedHead}. */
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

/** A review over a clean fake worktree whose `rev-parse` answers `answer`, refused as `guard` says. */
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
    "refuses when HEAD moves after the listing of a dirty worktree with no untracked entry",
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

/** A review of a dirty fake worktree listing `notes.txt` and `odd.bin`, the second read as `reading`. */
const entryRefused =
  (reading: EntryUnreadable | EntryAbsent, reason: string) =>
  (harness: Harness) => {
    const entries = fakeEntries({
      "notes.txt": plain("One.\n"),
      "odd.bin": reading,
    })
    const git = fakeGit({
      status: dirtyStatus,
      diff: new Uint8Array(),
      untracked: "notes.txt\u0000odd.bin\u0000",
      head: () => headAnswer(harness.base),
    })
    const read = readUncommittedWith(
      git.start,
      git.startBytes,
      entries.readEntry,
    )(home)
    const named = (error: unknown) =>
      Schema.is(UncommittedEntryUnreadable)(error) &&
      error.path === "odd.bin" &&
      error.reason === reason
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [], read),
      named,
    )
  }

/**
 * A review of a dirty fake worktree listing `docs/notes/odd.bin`, nested
 * two directories below the worktree, read as unreadable: the refusal keeps
 * its whole relative path, directory prefix included, not its basename
 * (dogfood-18 ruling 9, a follow-up of dogfood-18a's review 6).
 */
const nestedEntryRefused = (harness: Harness) => {
  const entries = fakeEntries({
    "odd.bin": new EntryUnreadable({ reason: "nested EIO" }),
  })
  const git = fakeGit({
    status: dirtyStatus,
    diff: new Uint8Array(),
    untracked: "docs/notes/odd.bin\u0000",
    head: () => headAnswer(harness.base),
  })
  const read = readUncommittedWith(
    git.start,
    git.startBytes,
    entries.readEntry,
  )(home)
  const named = (error: unknown) =>
    Schema.is(UncommittedEntryUnreadable)(error) &&
    error.path === "docs/notes/odd.bin" &&
    error.reason === "nested EIO"
  return Effect.tap(
    refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [], read),
      named,
    ),
    () =>
      Effect.sync(() => {
        expect(entries.read).toEqual([
          `${harness.worktree.path}/docs/notes/odd.bin`,
        ])
      }),
  )
}

describe("task review refuses an untracked entry it cannot record", () => {
  it.effect(
    "refuses an unreadable entry with exactly the reader's reason",
    () =>
      withHarness(
        {},
        entryRefused(
          new EntryUnreadable({ reason: "distinctive: injected EIO" }),
          "distinctive: injected EIO",
        ),
      ),
  )
  it.effect("refuses an entry gone before it was read with reason absent", () =>
    withHarness({}, entryRefused(new EntryAbsent(), "absent")),
  )
  it.effect("refuses a nested entry naming its whole relative path", () =>
    withHarness({}, nestedEntryRefused),
  )
})

const checkedRevision = Revision.make("d".repeat(40))

/**
 * The worktree check returns a revision other than the worktree's
 * creation base: the diff names the checked revision and the intent
 * records it.
 */
const diffAtChecked = (harness: Harness) =>
  Effect.gen(function* () {
    expect(harness.worktree.base).not.toBe(checkedRevision)
    const git = fakeGit({
      status: dirtyStatus,
      diff: new Uint8Array(),
      untracked: "",
      head: () => headAnswer(checkedRevision),
    })
    const read = readUncommittedWith(
      git.start,
      git.startBytes,
      fakeEntries({}).readEntry,
    )(home)
    const context = reviewContext(harness, read)
    const checked = {
      ...context,
      capabilities: {
        ...context.capabilities,
        checkWorktree: () => Effect.succeed(checkedRevision),
      },
    }
    harness.client.enqueue(codexReviewClean)
    yield* taskReview(checked, { taskFile: harness.taskFile, includes: [] })
    const diff = git.invocations
      .map(ownArgs)
      .filter((args) => args.includes("diff"))
    expect(diff.length).toBe(1)
    expect(diff[0]).toContain(checkedRevision)
    expect(diff[0]).not.toContain(harness.worktree.base)
    // The owner's ruling R6 on review mx8eleha-9lq3ss, F3: the intent
    // records the checked revision, not the creation base, as does the
    // brief it published.
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    expect(intended.headRevision).toBe(checkedRevision)
    expect(Schema.is(WorktreeUncommitted)(intended.worktree)).toBe(true)
    expect(readFileSync(intended.brief.path, "utf8")).toContain(
      `revision ${checkedRevision}, HEAD plus uncommitted changes`,
    )
  })

describe("task review's diff", () => {
  it.effect(
    "names the revision the worktree check returned, not the creation base",
    () => withHarness({}, diffAtChecked),
  )
})
