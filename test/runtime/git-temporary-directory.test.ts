// `TMPDIR` in the git environments (dogfood-50, test facts 1 and 2): for a
// given temporary directory, the clean, pinned text, pinned bytes and
// snapshot runners each record exactly today's variables, plus `TMPDIR`
// with the directory's value unchanged when it is absolute, and no
// `TMPDIR` key at all when it is empty or relative. Checked with recording
// process calls beneath the runners, so each of the four is seen.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  cleanGitIn,
  pinnedGitBytesIn,
  pinnedGitIn,
  snapshotGitIn,
} from "../../src/runtime/git-environment.ts"
import type {
  GitInvocation,
  StartGit,
  StartGitBytes,
} from "../../src/runtime/git-runners.ts"

/** A process call that records each invocation and prints nothing. */
const recordingStart =
  (calls: Array<GitInvocation>): StartGit =>
  (invocation) =>
    Effect.sync(() => {
      calls.push(invocation)
      return { exitCode: 0, stdout: "", stderr: "" }
    })

/** {@link recordingStart} for the bytes runner. */
const recordingBytesStart =
  (calls: Array<GitInvocation>): StartGitBytes =>
  (invocation) =>
    Effect.sync(() => {
      calls.push(invocation)
      return { exitCode: 0, stdout: new Uint8Array(), stderr: "" }
    })

/** A recorded identity whose values differ from each other and from every
 * clean value. */
const recorded = {
  path: "/state/worktree",
  gitDir: "/owner/.git/worktrees/worktree",
  commonDir: "/owner/.git",
}

const home = "/injected/home"
const indexFile = "/state/snapshot-1/index"

/** Today's clean variables, before dogfood-50. */
const clean = {
  PATH: "/usr/bin:/bin",
  HOME: home,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_ATTR_SOURCE: "4b825dc642cb6eb9a060e54bf8d69288fbe24904",
}

/** Today's pinned variables. */
const pinned = {
  ...clean,
  GIT_DIR: "/owner/.git/worktrees/worktree",
  GIT_WORK_TREE: "/state/worktree",
  GIT_COMMON_DIR: "/owner/.git",
}

/** Today's snapshot variables. */
const snapshot = { ...pinned, GIT_INDEX_FILE: indexFile }

/** The environment an invocation was given. */
const environmentOf = (call: GitInvocation) => call.env

/**
 * The environments the clean, pinned text, pinned bytes and snapshot
 * runners give one command each when the temporary directory reported is
 * `reported`.
 */
const environmentsFor = (reported: string) =>
  Effect.gen(function* () {
    const calls: Array<GitInvocation> = []
    const dir = () => reported
    const start = recordingStart(calls)
    const bytes = recordingBytesStart(calls)
    const at = recorded.path
    yield* cleanGitIn(dir)(start)(home)(at, ["a"])
    yield* pinnedGitIn(dir)(start)(home)(recorded)(at, ["b"])
    yield* pinnedGitBytesIn(dir)(bytes)(home)(recorded)(at, ["c"])
    yield* snapshotGitIn(dir)(start)(home)(recorded)(indexFile)(at, ["d"])
    return calls.map(environmentOf)
  })

/** Today's four environments, each with `extra` added. */
const todayWith = (extra: Readonly<Record<string, string>>) => [
  { ...clean, ...extra },
  { ...pinned, ...extra },
  { ...pinned, ...extra },
  { ...snapshot, ...extra },
]

/** Today's four environments, unchanged. */
const today = () => todayWith({})

/** The `TMPDIR` an invocation was given, if any. */
const temporaryOf = (call: GitInvocation) => call.env.TMPDIR

/** Whether an environment has a `TMPDIR` key, whatever its value. */
const hasTemporaryKey = (env: Readonly<Record<string, string>>) =>
  Object.keys(env).includes("TMPDIR")

describe("TMPDIR in the git environments", () => {
  it.effect(
    "an absolute directory goes to all four as TMPDIR, exactly as reported",
    () =>
      Effect.gen(function* () {
        const reported = "/private/var/folders/xy/T/"
        expect(yield* environmentsFor(reported)).toEqual(
          todayWith({ TMPDIR: reported }),
        )
        const plain = "/tmp"
        expect(yield* environmentsFor(plain)).toEqual(
          todayWith({ TMPDIR: plain }),
        )
        const untidy = "/var//tmp/./x/../"
        expect(yield* environmentsFor(untidy)).toEqual(
          todayWith({ TMPDIR: untidy }),
        )
      }),
  )

  it.effect(
    "an empty or relative directory leaves all four as today, no TMPDIR key",
    () =>
      Effect.gen(function* () {
        const notAbsolute = ["", "tmp", "./tmp", "../tmp/", "~/tmp", " /tmp"]
        const seen = yield* Effect.forEach(notAbsolute, environmentsFor)
        expect(seen).toEqual(notAbsolute.map(today))
        expect(seen.flat().filter(hasTemporaryKey)).toEqual([])
      }),
  )

  it.effect("reads the directory as each command starts, not when built", () =>
    Effect.gen(function* () {
      const calls: Array<GitInvocation> = []
      let reported = "/at-construction"
      const temporary = () => reported
      const start = recordingStart(calls)
      const bytes = recordingBytesStart(calls)
      const at = recorded.path
      const cleanCommand = cleanGitIn(temporary)(start)(home)(at, ["a"])
      const pinnedCommand = pinnedGitIn(temporary)(start)(home)(recorded)(at, [
        "b",
      ])
      const bytesCommand = pinnedGitBytesIn(temporary)(bytes)(home)(recorded)(
        at,
        ["c"],
      )
      const snapshotCommand = snapshotGitIn(temporary)(start)(home)(recorded)(
        indexFile,
      )(at, ["d"])

      reported = "/first"
      yield* cleanCommand
      yield* pinnedCommand
      reported = "/second"
      yield* bytesCommand
      yield* snapshotCommand
      expect(calls.map(temporaryOf)).toEqual([
        "/first",
        "/first",
        "/second",
        "/second",
      ])
    }),
  )
})
