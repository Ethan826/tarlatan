// `task review` refuses an untracked entry it cannot record, and names the
// revision the worktree check returned, not the creation base.
// Split from task-review-observation.test.ts; its full header is in
// task-review-head-moved.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { readFileSync } from "node:fs"
import {
  TaskReviewIntended,
  WorktreeUncommitted,
} from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { UncommittedEntryUnreadable } from "../../src/domain/task-review.ts"
import { readUncommittedWith } from "../../src/program/worktree-uncommitted.ts"
import { taskReview } from "../../src/program/task-review.ts"
import {
  EntryAbsent,
  EntryUnreadable,
} from "../../src/runtime/worktree-entries.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  dirtyStatus,
  fakeEntries,
  fakeGit,
  headAnswer,
  ownArgs,
} from "./fake-observation.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  refusedBefore,
  reviewContext,
  reviewedTask,
} from "./task-review-fixtures.ts"
import { home, plain } from "./task-review-observation-fixtures.ts"

/**
 * A review of a dirty fake worktree listing `notes.txt` and `odd.bin`, the
 * second read as `reading`.
 */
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

describe("task review's diff", () => {
  it.effect(
    "names the revision the worktree check returned, not the creation base",
    () => withHarness({}, diffAtChecked),
  )
})
