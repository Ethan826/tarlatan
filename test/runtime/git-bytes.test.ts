// The raw git runner (dogfood-18a ruling 1): stdout comes back as the
// bytes git printed, never decoded, a character split across chunks and a
// byte that is not UTF-8 included; stderr is decoded once as strict UTF-8,
// as `startGit` decodes it; a non-zero exit returns its stdout; and every
// failure, stderr that is not UTF-8, a git that could not start and a
// signal, carries the same `GitCommandFailed` that the text runner gives
// for the same child. Fake children play chosen chunks
// (git-split-output.test.ts), and one real start through a PATH holding a
// script named `git` shows the process call is shared.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import {
  readGitChild,
  readGitChildBytes,
  undecodableOutput,
} from "../../src/runtime/git-child.ts"
import { startGit, startGitBytes } from "../../src/runtime/git.ts"
import { binWith, loudMillis, withTemporaryDirectory } from "./loud-child.ts"
import { type Played, scriptedChild } from "./scripted-child.ts"

/** Stdout splits U+20AC between two chunks and ends with 0xFF; stderr splits
 * U+20AC too. */
const rawChunks: ReadonlyArray<Played> = [
  ["stdout", Uint8Array.from([0x41, 0xe2, 0x82])],
  ["stderr", Uint8Array.from([0xe2])],
  ["stdout", Uint8Array.from([0xac, 0xff])],
  ["stderr", Uint8Array.from([0x82, 0xac])],
  ["close", 0, null],
]

const bytesKept = Effect.gen(function* () {
  const output = yield* readGitChildBytes(["diff"], () =>
    scriptedChild(rawChunks),
  )
  expect(output).toEqual({
    exitCode: 0,
    stdout: Uint8Array.from([0x41, 0xe2, 0x82, 0xac, 0xff]),
    stderr: "€",
  })
})

const nonZeroKeepsStdout = Effect.gen(function* () {
  const chunks: ReadonlyArray<Played> = [
    ["stdout", Uint8Array.from([0xe9, 0x0a])],
    ["stderr", Uint8Array.from([0x6e, 0x6f])],
    ["close", 1, null],
  ]
  const output = yield* readGitChildBytes(["diff"], () => scriptedChild(chunks))
  expect(output).toEqual({
    exitCode: 1,
    stdout: Uint8Array.from([0xe9, 0x0a]),
    stderr: "no",
  })
})

/** A child whose stderr holds 0xFF and which exits 3. */
const undecodableStderr: ReadonlyArray<Played> = [
  ["stdout", Uint8Array.from([0x41])],
  ["stderr", Uint8Array.from([0xff])],
  ["close", 3, null],
]

/** A child that could not start. */
const notStarted: ReadonlyArray<Played> = [
  ["error", { message: "spawn git ENOENT" }],
]

/** A child that SIGTERM ended after it printed a diagnostic. */
const signaled: ReadonlyArray<Played> = [
  ["stderr", Uint8Array.from([0x62, 0x79, 0x65])],
  ["close", null, "SIGTERM"],
]

/** A child that SIGKILL ended after it printed stderr that is not UTF-8. */
const signaledUndecodable: ReadonlyArray<Played> = [
  ["stderr", Uint8Array.from([0xfe])],
  ["close", null, "SIGKILL"],
]

/** Both runners' failures for one script: the text runner's, then the raw
 * runner's. */
const failures = (events: ReadonlyArray<Played>) =>
  Effect.all([
    Effect.flip(readGitChild(["diff"], () => scriptedChild(events))),
    Effect.flip(readGitChildBytes(["diff"], () => scriptedChild(events))),
  ])

const sameFailures = Effect.gen(function* () {
  const expected = [
    new GitCommandFailed({
      args: ["diff"],
      exitCode: Option.some(3),
      stderr: undecodableOutput,
    }),
    new GitCommandFailed({
      args: ["diff"],
      exitCode: Option.none(),
      stderr: "spawn git ENOENT",
    }),
    new GitCommandFailed({
      args: ["diff"],
      exitCode: Option.none(),
      stderr: "git was ended by SIGTERM\nbye",
    }),
    new GitCommandFailed({
      args: ["diff"],
      exitCode: Option.none(),
      stderr: `git was ended by SIGKILL\n${undecodableOutput}`,
    }),
  ]
  const scripts = [undecodableStderr, notStarted, signaled, signaledUndecodable]
  const results = yield* Effect.forEach(scripts, failures)
  expect(results.map(([text]) => text)).toEqual(expected)
  expect(results.map(([, raw]) => raw)).toEqual(expected)
})

describe("the raw git output adapter", () => {
  it.effect(
    "returns stdout byte for byte and decodes stderr whole across chunks",
    () => bytesKept,
  )
  it.effect(
    "returns the stdout and the exit code of a non-zero exit",
    () => nonZeroKeepsStdout,
  )
  it.effect(
    "fails exactly as the text adapter does for bad stderr, no start and a " +
      "signal",
    () => sameFailures,
  )
})

/** A `git` script that prints the bytes "caf", 0xE9 and a newline, then exits
 * 1. */
const latinGit = (dir: string) =>
  binWith(dir, "git", "#!/bin/sh\nprintf 'caf\\351\\n'\nexit 1\n")

const realStart = (dir: string) =>
  Effect.gen(function* () {
    const bin = latinGit(dir)
    const output = yield* startGitBytes({
      cwd: dir,
      args: ["diff"],
      env: { PATH: bin },
    })
    expect(output).toEqual({
      exitCode: 1,
      stdout: Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x0a]),
      stderr: "",
    })
    const text = yield* Effect.flip(
      startGit({ cwd: dir, args: ["diff"], env: { PATH: bin } }),
    )
    expect(text).toEqual(
      new GitCommandFailed({
        args: ["diff"],
        exitCode: Option.some(1),
        stderr: undecodableOutput,
      }),
    )
    const missing = { cwd: `${dir}/absent`, args: ["diff"], env: { PATH: bin } }
    expect(yield* Effect.flip(startGitBytes(missing))).toEqual(
      yield* Effect.flip(startGit(missing)),
    )
  })

describe("startGitBytes", () => {
  it.effect(
    "starts git as startGit does and returns stdout that is not UTF-8 as bytes",
    () => withTemporaryDirectory(realStart),
    loudMillis,
  )
})
