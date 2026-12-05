// How a short-lived child's ending is reported (dogfood-15, owner rulings
// 1 and 3), split from output-bound.test.ts. A signal the child sends
// itself, from outside tarlatan, is still reported by git, the `ps`
// listing and the version read; each test signals nothing, and only its
// own script signals itself. A start that fails resolves once with each
// start's failure: `GitCommandFailed` with no exit code for git.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { LocalZone } from "../../src/domain/launcher.ts"
import {
  ClientStartFailed,
  ProcessReadFailed,
} from "../../src/domain/process.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { readClientVersionWith } from "../../src/runtime/client-version.ts"
import { startGit } from "../../src/runtime/git.ts"
import { readProcessesAt } from "../../src/runtime/processes.ts"
import { binWith, loudMillis, withTemporaryDirectory } from "./loud-child.ts"

/** A script that ends itself with TERM: a signal from outside tarlatan. */
const selfTerminating = "#!/bin/sh\necho before >&2\nkill -TERM $$\n"

const gitReportsSignal = (dir: string) =>
  Effect.gen(function* () {
    const bin = binWith(dir, "git", selfTerminating)
    const failure = yield* Effect.flip(
      startGit({ cwd: dir, args: ["status"], env: { PATH: bin } }),
    )
    expect(failure.exitCode).toEqual(Option.none())
    expect(failure.stderr).toBe("git was ended by SIGTERM\nbefore\n")
  })

const listingReportsSignal = (dir: string) =>
  Effect.gen(function* () {
    const bin = binWith(dir, "ps", selfTerminating)
    const failure = yield* Effect.flip(
      readProcessesAt(`${bin}/ps`)(new LocalZone()),
    )
    expect(failure.reason).toBe("ps was ended by SIGTERM\nbefore\n")
  })

const versionReportsSignal = (dir: string) =>
  Effect.gen(function* () {
    const bin = binWith(dir, Clients.Claude, selfTerminating)
    const failure = yield* Effect.flip(
      readClientVersionWith({ cwd: dir, env: { PATH: bin } })(Clients.Claude),
    )
    expect(failure.reason).toBe(
      `${Clients.Claude} was ended by SIGTERM\nbefore\n`,
    )
  })

describe("a signal from another process is still reported", () => {
  it.effect(
    "by startGit, with no exit code",
    () => withTemporaryDirectory(gitReportsSignal),
    loudMillis,
  )
  it.effect(
    "by the listing",
    () => withTemporaryDirectory(listingReportsSignal),
    loudMillis,
  )
  it.effect(
    "by the version read",
    () => withTemporaryDirectory(versionReportsSignal),
    loudMillis,
  )
})

const gitNotStarted = (dir: string) =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      startGit({
        cwd: `${dir}/missing`,
        args: ["status"],
        env: { PATH: "/usr/bin:/bin" },
      }),
    )
    expect(Schema.is(GitCommandFailed)(failure)).toBe(true)
    expect(failure.exitCode).toEqual(Option.none())
  })

const listingNotStarted = (dir: string) =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      readProcessesAt(`${dir}/missing/ps`)(new LocalZone()),
    )
    expect(Schema.is(ProcessReadFailed)(failure)).toBe(true)
  })

const versionNotStarted = (dir: string) =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      readClientVersionWith({
        cwd: `${dir}/missing`,
        env: { PATH: "/usr/bin:/bin" },
      })(Clients.Codex),
    )
    expect(Schema.is(ClientStartFailed)(failure)).toBe(true)
    expect(failure.argv).toEqual([Clients.Codex, "--version"])
  })

describe("a start that fails resolves with the start failure", () => {
  it.effect(
    "startGit, in a directory that does not exist, with no exit code",
    () => withTemporaryDirectory(gitNotStarted),
    loudMillis,
  )
  it.effect(
    "the listing, with no program",
    () => withTemporaryDirectory(listingNotStarted),
    loudMillis,
  )
  it.effect(
    "the version read, in a directory that does not exist",
    () => withTemporaryDirectory(versionNotStarted),
    loudMillis,
  )
})
