// The snapshot preflight refuses a FIFO or a socket before staging, and leaves
// ignored paths alone.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { spawnSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { SpecialFile } from "../../src/domain/snapshot-preflight.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import {
  commandOf,
  inSupervisor,
  recordingStart,
  snapshotWith,
  type Setting,
} from "./snapshot-setting.ts"
import { refusedBeforeStaging } from "./snapshot-preflight-fixtures.ts"

/** Makes a FIFO at `path`. */
const makeFifo = (path: string) => {
  const made = spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" })
  expect(made.status).toBe(0)
}

/** Runs `use` while a Unix socket listens at `path`, closing it afterwards. */
const withSocket = <A, E>(path: string, use: Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.callback<ReturnType<typeof createServer>>((resume) => {
      const server = createServer()
      server.listen(path, () => {
        resume(Effect.succeed(server))
      })
    }),
    () => use,
    (server) =>
      Effect.callback<boolean>((resume) => {
        server.close(() => {
          resume(Effect.succeed(true))
        })
      }),
  )

/**
 * Takes the snapshot through a recording process call and requires it to stage
 * and succeed.
 */
const stagedAndTaken = (setting: Setting) =>
  Effect.gen(function* () {
    const calls: Array<GitInvocation> = []
    yield* snapshotWith(recordingStart(calls))(setting)
    expect(calls.map(commandOf).map((command) => command[0])).toContain(
      "write-tree",
    )
  })

describe("the preflight refuses before staging", () => {
  it.effect(
    "a FIFO",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        makeFifo(`${setting.identity.path}/pipe`)
        yield* refusedBeforeStaging(setting, [
          new SpecialFile({ path: "pipe" }),
        ])
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a FIFO alone in a directory git lists nothing from",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        mkdirSync(`${setting.identity.path}/run`)
        makeFifo(`${setting.identity.path}/run/pipe`)
        yield* refusedBeforeStaging(setting, [
          new SpecialFile({ path: "run/pipe" }),
        ])
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a socket",
    inSupervisor((setting) =>
      withSocket(
        `${setting.identity.path}/sock`,
        refusedBeforeStaging(setting, [new SpecialFile({ path: "sock" })]),
      ),
    ),
    repositoryMillis,
  )
  it.effect(
    "a FIFO at a path the base tracks, though an ignore pattern matches it",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        writeFileSync(`${setting.identity.path}/.gitignore`, "a.txt\n")
        rmSync(`${setting.identity.path}/a.txt`, {
          recursive: false,
          force: false,
        })
        makeFifo(`${setting.identity.path}/a.txt`)
        yield* refusedBeforeStaging(setting, [
          new SpecialFile({ path: "a.txt" }),
        ])
      }),
    ),
    repositoryMillis,
  )
})

describe("the preflight leaves ignored paths alone", () => {
  it.effect(
    "an ignored FIFO beside covered files",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        writeFileSync(`${setting.identity.path}/.gitignore`, "*.pipe\n")
        makeFifo(`${setting.identity.path}/app.pipe`)
        yield* stagedAndTaken(setting)
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a nested repository and a FIFO inside an ignored directory",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        const top = setting.identity.path
        writeFileSync(`${top}/.gitignore`, "vendor/\n")
        mkdirSync(`${top}/vendor`)
        yield* git(`${top}/vendor`, "init", "--quiet", "-b", "main", "lib")
        makeFifo(`${top}/vendor/pipe`)
        yield* stagedAndTaken(setting)
      }),
    ),
    repositoryMillis,
  )
})
