// `stateFiles.publishPrivate`: never writes into a stale temporary file a
// reader holds, and publishes at mode 0600 whatever the directory or old file.
// Split from state-files.test.ts; its full header is in state-files.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import type { Sha256 } from "../../src/domain/session.ts"
import { stateFiles } from "../../src/runtime/state-files.ts"
import { privateFileMode } from "../../src/runtime/state-file-publish.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import {
  withTemporaryDirectory,
  abc,
  abcSha256,
} from "./state-files-fixtures.ts"

// A private publish (dogfood-9 review D9-REVIEW-11): the copy of a
// reviewer's rollout is 0600 whatever the umask and the directory's mode,
// and a stale temporary file left at 0644 does not carry its mode over.
// The shared publish over the same stale file is the control: it keeps
// 0644, so the private case's 0600 comes from the descriptor's mode and
// not from the test's setup.

/** The permission bits of a file's mode. */
const permissionBits = 0o777

/** A world-readable mode, as umask 022 gives a new file. */
const worldReadable = 0o644

/** A directory any local user may list and enter, as an existing state
 * directory may be. */
const openDirectory = 0o755

/** The permission bits of the file at `path`. */
const modeOf = (path: string) => lstatSync(path).mode & permissionBits

const privateUnderOpenDirectory = (dir: string) =>
  Effect.gen(function* () {
    chmodSync(dir, openDirectory)
    expect(yield* stateFiles.publishPrivate(`${dir}/rollout.jsonl`, abc)).toBe(
      abcSha256,
    )
    expect(readFileSync(`${dir}/rollout.jsonl`, "utf8")).toBe("abc")
    expect(modeOf(`${dir}/rollout.jsonl`)).toBe(privateFileMode)
    expect(existsSync(`${dir}/rollout.jsonl.tmp`)).toBe(false)
  })

const privateOverStaleTemporary = (dir: string) =>
  Effect.gen(function* () {
    chmodSync(dir, openDirectory)
    writeFileSync(`${dir}/rollout.jsonl.tmp`, "left by a crash")
    chmodSync(`${dir}/rollout.jsonl.tmp`, worldReadable)
    yield* stateFiles.publishPrivate(`${dir}/rollout.jsonl`, abc)
    expect(modeOf(`${dir}/rollout.jsonl`)).toBe(privateFileMode)
  })

const sharedKeepsStaleMode = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/state.tmp`, "left by a crash")
    chmodSync(`${dir}/state.tmp`, worldReadable)
    yield* stateFiles.publish(`${dir}/state`, abc)
    expect(modeOf(`${dir}/state`)).toBe(worldReadable)
  })

// A reader that opened the stale temporary file while it was 0644
// (review D9-REVIEW-16) must never read the new bytes through that
// descriptor: the private publish creates a new file rather than
// truncating and rewriting the stale one. The shared publish, which
// does rewrite the stale file, is the control: the same descriptor
// reads its new bytes, so the check can tell the two apart.

/** What a crash left in the stale temporary file: "old". */
const staleBytes = Uint8Array.from([0x6f, 0x6c, 0x64])

/**
 * Plants a stale 0644 temporary file beside `final`, opens it for
 * reading as another local user could, runs `publish`, and returns what
 * that descriptor reads afterwards.
 */
const readThroughStaleDescriptor = (
  final: string,
  publish: (
    path: string,
    bytes: Uint8Array,
  ) => Effect.Effect<Sha256, StateFileFailed>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      writeFileSync(`${final}.tmp`, staleBytes)
      chmodSync(`${final}.tmp`, worldReadable)
      return openSync(`${final}.tmp`, "r")
    }),
    (descriptor) =>
      Effect.andThen(
        publish(final, abc),
        Effect.sync(() => Uint8Array.from(readFileSync(descriptor))),
      ),
    (descriptor) =>
      Effect.sync(() => {
        closeSync(descriptor)
      }),
  )

const privateHidesFromStaleReader = (dir: string) =>
  Effect.gen(function* () {
    chmodSync(dir, openDirectory)
    const seen = yield* readThroughStaleDescriptor(
      `${dir}/rollout.jsonl`,
      stateFiles.publishPrivate,
    )
    expect(seen).toEqual(staleBytes)
    expect(readFileSync(`${dir}/rollout.jsonl`, "utf8")).toBe("abc")
    expect(modeOf(`${dir}/rollout.jsonl`)).toBe(privateFileMode)
  })

const sharedShowsStaleReader = (dir: string) =>
  Effect.gen(function* () {
    const seen = yield* readThroughStaleDescriptor(
      `${dir}/state`,
      stateFiles.publish,
    )
    expect(seen).toEqual(abc)
  })

describe("stateFiles.publishPrivate", () => {
  it.effect(
    "never writes the new bytes into a stale temporary file a reader holds " +
      "open",
    () => withTemporaryDirectory(privateHidesFromStaleReader),
  )
  it.effect(
    "control: the shared publish rewrites the stale file that reader holds " +
      "open",
    () => withTemporaryDirectory(sharedShowsStaleReader),
  )
  it.effect("publishes at mode 0600 in a 0755 directory", () =>
    withTemporaryDirectory(privateUnderOpenDirectory),
  )
  it.effect("publishes at mode 0600 over a stale temporary file at 0644", () =>
    withTemporaryDirectory(privateOverStaleTemporary),
  )
  it.effect(
    "control: the shared publish over the same stale file keeps 0644",
    () => withTemporaryDirectory(sharedKeepsStaleMode),
  )
})
