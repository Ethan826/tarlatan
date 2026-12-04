// git keeps every byte and decodes them once (dogfood-15, owner ruling 3),
// split from output-bound.test.ts: its output adapter, fed chosen chunks
// that split a character, decodes it whole, and a fake git printing about
// 4 MiB of three-byte characters, which pipe chunks split, decodes exactly.
// A character that is never completed still gives `undecodableOutput`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { readGitChild, undecodableOutput } from "../../src/runtime/git-child.ts"
import { startGit } from "../../src/runtime/git.ts"
import { binWith, loudMillis, withTemporaryDirectory } from "./loud-child.ts"
import { type Played, scriptedChild } from "./scripted-child.ts"

/** U+20AC, the euro sign, as its three UTF-8 bytes. */
const euroBytes = [0xe2, 0x82, 0xac]

/** How many euro signs the large file holds: just over 4 MiB of bytes, so pipe
 * chunks split some of them. */
const euroCount = 1_398_102

/** Writes `<dir>/large` with `euroCount` euro signs, then `tail`, and a `git`
 * that prints it. */
const largeFileGit = (dir: string, tail: ReadonlyArray<number>) => {
  const bytes = new Uint8Array(euroCount * euroBytes.length + tail.length)
  for (let index = 0; index < euroCount; index += 1)
    bytes.set(euroBytes, index * euroBytes.length)
  bytes.set(tail, euroCount * euroBytes.length)
  writeFileSync(`${dir}/large`, bytes)
  return binWith(dir, "git", `#!/bin/sh\nexec /bin/cat "${dir}/large"\n`)
}

const splitCharactersDecode = (dir: string) =>
  Effect.gen(function* () {
    const bin = largeFileGit(dir, [])
    const output = yield* startGit({ cwd: dir, args: [], env: { PATH: bin } })
    expect(output.exitCode).toBe(0)
    expect(output.stdout.length).toBe(euroCount)
    expect(output.stdout).toBe("€".repeat(euroCount))
  })

const invalidTailRefused = (dir: string) =>
  Effect.gen(function* () {
    const bin = largeFileGit(dir, [0xff])
    const failure = yield* Effect.flip(
      startGit({ cwd: dir, args: ["show"], env: { PATH: bin } }),
    )
    expect(failure).toEqual(
      new GitCommandFailed({
        args: ["show"],
        exitCode: Option.some(0),
        stderr: undecodableOutput,
      }),
    )
  })

/** The chunks of a git child that splits U+20AC between three chunks on stdout
 * and two on stderr. */
const splitEuroChunks: ReadonlyArray<Played> = [
  ["stdout", Uint8Array.from([0x41, 0xe2])],
  ["stderr", Uint8Array.from([0xe2, 0x82])],
  ["stdout", Uint8Array.from([0x82])],
  ["stderr", Uint8Array.from([0xac])],
  ["stdout", Uint8Array.from([0xac, 0x42])],
  ["close", 0, null],
]

/** A lead byte of U+20AC whose continuation never arrives: the stream ends on
 * "A" instead. */
const truncatedEuroChunks: ReadonlyArray<Played> = [
  ["stdout", Uint8Array.from([0xe2])],
  ["stdout", Uint8Array.from([0x82])],
  ["stdout", Uint8Array.from([0x41])],
  ["close", 0, null],
]

const chosenSplitsDecode = Effect.gen(function* () {
  const output = yield* readGitChild(["show"], () =>
    scriptedChild(splitEuroChunks),
  )
  expect(output).toEqual({ exitCode: 0, stdout: "A€B", stderr: "€" })
})

const chosenTruncationRefused = Effect.gen(function* () {
  const failure = yield* Effect.flip(
    readGitChild(["show"], () => scriptedChild(truncatedEuroChunks)),
  )
  expect(failure).toEqual(
    new GitCommandFailed({
      args: ["show"],
      exitCode: Option.some(0),
      stderr: undecodableOutput,
    }),
  )
})

describe("git's output adapter joins chosen chunks before decoding", () => {
  it.effect(
    "decodes a character split across chunks on either stream",
    () => chosenSplitsDecode,
  )
  it.effect(
    "still refuses a character that is never completed",
    () => chosenTruncationRefused,
  )
})

describe("startGit decodes the whole output once", () => {
  it.effect(
    "decodes about 4 MiB of three-byte characters, split across chunks, " +
      "exactly",
    () => withTemporaryDirectory(splitCharactersDecode),
    loudMillis,
  )

  it.effect(
    "still refuses about 4 MiB of output ending in a byte that is not UTF-8",
    () => withTemporaryDirectory(invalidTailRefused),
    loudMillis,
  )
})
