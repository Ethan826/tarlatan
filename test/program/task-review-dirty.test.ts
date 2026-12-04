// A task review of a real worktree with uncommitted changes (dogfood-18a
// rulings 1 and 2): a tracked file holding a Latin-1 byte no longer
// refuses the review, and the digest is the SHA-256 of the manifest this
// test builds by hand from its own `git diff`; an untracked file the
// reader cannot open refuses the review before anything is published,
// appended or launched; and the digest follows the owner-execute bit, a
// link's text and not its target's contents, and the bytes of a binary
// edit, each edit's digest being that of a manifest built by hand from
// this test's own `git diff --binary`, which carries the binary patch.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { TextEncoder } from "node:util"
import {
  TaskReviewIntended,
  WorktreeUncommitted,
} from "../../src/domain/events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { UncommittedEntryUnreadable } from "../../src/domain/task-review.ts"
import { pinnedGitEnvironment } from "../../src/runtime/git.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import {
  realUncommitted,
  refusedBefore,
  reviewedTask,
} from "./task-review-fixtures.ts"

const encoder = new TextEncoder()

/** The time this test's own git run may take, in milliseconds. */
const ownGitMillis = 30_000

/**
 * This test's own `git diff` of the worktree against `base`, written out
 * here rather than taken from production's `trackedDiffArgs`, so a change
 * to those arguments cannot move the observed and the expected digests
 * together (review mx8dflux-faovhs, F2): the hook and monitor overrides,
 * then the net diff of the index and the working tree, binary included,
 * with no rename detection, external driver, text conversion or color.
 */
const ownDiffArgs = (base: string) => [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.fsmonitor=false",
  "-c",
  "commit.gpgsign=false",
  "--no-optional-locks",
  "diff",
  "--binary",
  "--no-renames",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  base,
  "--",
]

/**
 * The tracked diff's bytes as this test's own git run prints them, never
 * decoded: Node's `spawnSync` with no encoding gives git's stdout as raw
 * bytes (test/program/raw-spawn-sync.d.ts).
 */
const ownDiff = (harness: Harness) => {
  const run = spawnSync("git", ownDiffArgs(harness.base), {
    cwd: harness.worktree.path,
    env: pinnedGitEnvironment(emptyHome, harness.worktree),
    timeout: ownGitMillis,
  })
  expect(run.error).toBeUndefined()
  expect(run.status).toBe(0)
  return run.stdout
}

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
      `"untracked":[["notes.txt","file plain ${sha256Of(encoder.encode("One.\n"))}"]]}`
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

/** The digest the observation records for the harness's worktree now. */
const digestNow = (harness: Harness) =>
  Effect.map(realUncommitted(harness.worktree, harness.base), (reading) =>
    Schema.is(WorktreeUncommitted)(reading)
      ? Option.some(reading.changesSha256)
      : Option.none(),
  )

const executableBitCounts = (harness: Harness) =>
  Effect.gen(function* () {
    const script = `${harness.worktree.path}/run.sh`
    writeFileSync(script, "echo run\n")
    chmodSync(script, 0o644)
    const plain = yield* digestNow(harness)
    chmodSync(script, 0o744)
    const executable = yield* digestNow(harness)
    expect(Option.isSome(plain)).toBe(true)
    expect(executable).not.toEqual(plain)
  })

const linkTextCounts = (harness: Harness) =>
  Effect.gen(function* () {
    const link = `${harness.worktree.path}/pointer`
    writeFileSync(`${harness.dir}/target-a`, "Same.\n")
    writeFileSync(`${harness.dir}/target-b`, "Same.\n")
    symlinkSync(`${harness.dir}/target-a`, link)
    const first = yield* digestNow(harness)
    rmSync(link, { recursive: false, force: false })
    symlinkSync(`${harness.dir}/target-b`, link)
    const retargeted = yield* digestNow(harness)
    writeFileSync(`${harness.dir}/target-b`, "Changed.\n")
    const targetEdited = yield* digestNow(harness)
    expect(Option.isSome(first)).toBe(true)
    expect(retargeted).not.toEqual(first)
    expect(targetEdited).toEqual(retargeted)
  })

/** The line git prints before the encoded contents of a binary file's change. */
const binaryPatchMarker = encoder.encode("GIT binary patch")

/** Whether `needle`'s bytes appear, in order and adjacent, somewhere in `haystack`. */
const containsBytes = (haystack: Uint8Array, needle: Uint8Array) =>
  Arr.some(Arr.range(0, haystack.length - needle.length), (start) =>
    needle.every((byte, offset) => haystack[start + offset] === byte),
  )

/**
 * The digest of the manifest this test builds by hand for a worktree whose
 * only change is tracked: its own `git diff --binary`, asserted to carry
 * the binary patch itself (review mx8dy9uz-9i9dm2, F1: without `--binary`
 * git prints only an index line, whose blob ID alone could tell two edits
 * apart), and no untracked entry.
 */
const binaryManifestDigest = (harness: Harness) => {
  const diff = ownDiff(harness)
  expect(containsBytes(diff, binaryPatchMarker)).toBe(true)
  const manifest = `{"diffSha256":"${sha256Of(diff)}","untracked":[]}`
  return Option.some(Sha256.make(sha256Of(encoder.encode(manifest))))
}

const binaryEditsDiffer = (harness: Harness) =>
  Effect.gen(function* () {
    const tracked = `${harness.worktree.path}/greeting.txt`
    writeFileSync(tracked, Uint8Array.from([0x00, 0x01, 0x02, 0x03]))
    const first = yield* digestNow(harness)
    expect(first).toEqual(binaryManifestDigest(harness))
    writeFileSync(tracked, Uint8Array.from([0x00, 0x01, 0x02, 0x04]))
    const second = yield* digestNow(harness)
    expect(second).toEqual(binaryManifestDigest(harness))
    expect(Option.isSome(first)).toBe(true)
    expect(second).not.toEqual(first)
  })

describe("the digest of a real worktree's uncommitted changes", () => {
  it.effect(
    "changes when only the owner-execute bit of an untracked file changes",
    () => withHarness({ repository: true }, executableBitCounts),
    repositoryHarnessMillis,
  )
  it.effect(
    "changes when a link is retargeted to equal contents, and not when its target changes",
    () => withHarness({ repository: true }, linkTextCounts),
    repositoryHarnessMillis,
  )
  it.effect(
    "differs for two edits of a tracked binary file against the same base",
    () => withHarness({ repository: true }, binaryEditsDiffer),
    repositoryHarnessMillis,
  )
})
