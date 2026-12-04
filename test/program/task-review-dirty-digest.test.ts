// The digest of a real worktree with changes: it changes with an execute bit, a
// retargeted link or an edited binary, and not with equal contents.
// Split from task-review-dirty.test.ts; its full header is in
// task-review-dirty-records.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { chmodSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { WorktreeUncommitted } from "../../src/domain/events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { realUncommitted } from "./task-review-fixtures.ts"
import { encoder, ownDiff } from "./task-review-dirty-fixtures.ts"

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

/**
 * The line git prints before the encoded contents of a binary file's change.
 */
const binaryPatchMarker = encoder.encode("GIT binary patch")

/**
 * Whether `needle`'s bytes appear, in order and adjacent, somewhere in
 * `haystack`.
 */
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
    "changes when a link is retargeted to equal contents, and not when " +
      "its target changes",
    () => withHarness({ repository: true }, linkTextCounts),
    repositoryHarnessMillis,
  )
  it.effect(
    "differs for two edits of a tracked binary file against the same base",
    () => withHarness({ repository: true }, binaryEditsDiffer),
    repositoryHarnessMillis,
  )
})
