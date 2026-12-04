// A task review of a real worktree with uncommitted changes (dogfood-18a
// rulings 1 and 2): a tracked file holding a Latin-1 byte no longer
// refuses the review, and the digest is the SHA-256 of the manifest this
// test builds by hand from its own `git diff`; an untracked file the
// reader cannot open refuses the review before anything is published,
// appended or launched; and the digest follows the owner-execute bit, a
// link's text and not its target's contents, and the bytes of a binary
// edit, each edit's digest being that of a manifest built by hand from
// this test's own `git diff --binary`, which carries the binary patch.

// A task review of a real worktree with uncommitted changes (dogfood-18a
// rulings 1 and 2): a tracked file holding a Latin-1 byte no longer
// refuses the review, and the digest is the SHA-256 of the manifest this
// test builds by hand from its own `git diff`; an untracked file the
// reader cannot open refuses the review before anything is published,
// appended or launched. How the digest follows an execute bit, a link
// or a binary edit is in task-review-dirty-digest.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { chmodSync, readFileSync, writeFileSync } from "node:fs"
import {
  TaskReviewIntended,
  WorktreeUncommitted,
} from "../../src/domain/events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { UncommittedEntryUnreadable } from "../../src/domain/task-review.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  realUncommitted,
  refusedBefore,
  reviewedTask,
} from "./task-review-fixtures.ts"
import { encoder, ownDiff } from "./task-review-dirty-fixtures.ts"

const latinDiffReviewed = (harness: Harness) =>
  Effect.gen(function* () {
    const { path } = harness.worktree
    writeFileSync(
      `${path}/greeting.txt`,
      Uint8Array.from([0x43, 0x61, 0x66, 0xe9, 0x0a]),
    )
    writeFileSync(`${path}/notes.txt`, "One.\n")
    const diff = ownDiff(harness)
    expect(diff.includes(0xe9)).toBe(true)
    const manifest =
      `{"diffSha256":"${sha256Of(diff)}",` +
      `"untracked":[["notes.txt","file plain ` +
      `${sha256Of(encoder.encode("One.\n"))}"]]}`
    yield* reviewedTask(
      harness,
      codexReviewClean,
      harness.taskFile,
      [],
      realUncommitted,
    )
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    expect(intended.worktree).toEqual(
      new WorktreeUncommitted({
        changesSha256: Sha256.make(sha256Of(encoder.encode(manifest))),
      }),
    )
  })

const unreadableRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const secret = `${harness.worktree.path}/secret.txt`
    writeFileSync(secret, "Hidden.\n")
    chmodSync(secret, 0o000)
    expect(() => readFileSync(secret)).toThrow()
    const named = (error: unknown) =>
      Schema.is(UncommittedEntryUnreadable)(error) &&
      error.path === "secret.txt"
    yield* refusedBefore(
      harness,
      reviewedTask(
        harness,
        codexReviewClean,
        harness.taskFile,
        [],
        realUncommitted,
      ),
      named,
    )
  })

describe("task review of a real worktree with uncommitted changes", () => {
  it.effect(
    "records a tracked diff with a Latin-1 byte by the digest of its raw bytes",
    () => withHarness({ repository: true }, latinDiffReviewed),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses an untracked file of mode 000, naming its relative path",
    () => withHarness({ repository: true }, unreadableRefused),
    repositoryHarnessMillis,
  )
})
