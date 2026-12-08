// C8 with real processes (dogfood-26 ruling 5; correction F4): `tl check`
// runs as its own Bun process with a command that marks itself ready and
// then sleeps. Once the command has marked itself ready (not merely once
// `CheckCommandStarted` is in the log, which shows only that the holder
// spawned), the test SIGKILLs the holder and then `tl`, and checks with
// `ps` that a member of the group that is not a zombie survived both.
// Then a new `tl check` is refused with `CheckStillRunning` and leaves the
// log as it was, `status` shows the check in progress, and `tl await` keeps
// waiting until its timeout. Once the group is killed, `status` and
// `await` read the check as `NotRun(Interrupted)`, and the next check
// removes the leftover directory before its command runs: the command
// itself records that the directory was gone. A check that ended but whose
// directory could not be removed (its command left a directory it may not
// write) leaves it after `CheckEnded`; the next check removes it before its
// command runs too. Counterexample: the lock or the launcher alone read as
// liveness.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { spawn } from "bun"
import { chmodSync, existsSync, openSync } from "node:fs"
import { dirname } from "node:path"
import { CheckCommandStarted } from "../../src/domain/check-events.ts"
import { type GroupedProcess, UtcZone } from "../../src/domain/launcher.ts"
import { decodeUtcGroupPs } from "../../src/format/utc-start.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { CheckResult } from "../../src/program/check-context.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { loggedEvents } from "../program/production-harness-ledger.ts"
import {
  configOf,
  type Layout,
  withLayout,
  writeConfig,
} from "../program/production-harness-layout.ts"
import {
  cli,
  openedSession,
  succeeded,
} from "../program/production-harness-run.ts"
import { node } from "./tl-test-environment.ts"

/** The CLI's entry, run as its own process. */
const entry = `${import.meta.dirname}/../../src/facade/main.ts`

/** How long the whole case may take: several Bun starts and three checks. */
const c8Millis = endToEndMillis * 3

/** How often the log or a marker is read while waiting, in ms. */
const pollMillis = 200

/** How many reads a wait takes at most. */
const pollLimit = 150

/** A `checks` block whose one command runs `argv`. */
const checksRunning = (argv: ReadonlyArray<string>) => ({
  commands: [{ name: "test", argv, timeoutSeconds: 120 }],
})

/** The environment of every run: Node's directory first on PATH. */
const pathOf = (layout: Layout) =>
  `${dirname(node.path)}:${layout.bin}:/usr/bin:/bin`

/** Starts `tl check` as its own process, its output dropped. */
const startedCheck = (layout: Layout) =>
  Effect.sync(() => {
    const sink = openSync("/dev/null", "w")
    return spawn(
      [process.execPath, entry, "--config", layout.configPath, "check"],
      {
        cwd: layout.root,
        env: { PATH: pathOf(layout), FAKE_RECORD: layout.record },
        stdin: "ignore",
        stdout: sink,
        stderr: sink,
      },
    )
  })

/** The decoder of a printed check result. */
const decodeResult = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.toCodecJson(CheckResult)),
)

/** Writes a configuration whose one check command runs `argv`. */
const configured = (layout: Layout, argv: ReadonlyArray<string>) => {
  writeConfig(layout, configOf(layout, { checks: checksRunning(argv) }))
}

/** A shell command that records at `mark` that `path` is already gone. */
const goneAtRun = (path: string, mark: string) => [
  "/bin/sh",
  "-c",
  `test ! -e '${path}' && touch '${mark}'`,
]

/** Waits until `found` gives a value, polling. */
const waitedFor = <A>(
  found: Effect.Effect<Option.Option<A>, unknown>,
  what: string,
  left = pollLimit,
): Effect.Effect<A, unknown> =>
  Effect.flatMap(found, (value) =>
    Option.match(value, {
      onSome: Effect.succeed,
      onNone: () =>
        left <= 0
          ? Effect.fail(`${what} never came`)
          : Effect.andThen(
              Effect.sleep(pollMillis),
              waitedFor(found, what, left - 1),
            ),
    }),
  )

/** The first `CheckCommandStarted` in the log, if any. */
const holderIn = (layout: Layout) =>
  Effect.map(loggedEvents(layout), (events) =>
    Arr.findFirst(events, Schema.is(CheckCommandStarted)),
  )

/** Whether a file is there, as an option for {@link waitedFor}. */
const fileThere = (path: string) =>
  Effect.sync(() => (existsSync(path) ? Option.some(path) : Option.none()))

/**
 * The pids of the members of group `groupId` that are not zombies, from
 * production's UTC listing with groups.
 */
const liveMembers = (groupId: number) =>
  Effect.map(listedRows, (rows) =>
    Arr.map(Arr.filter(rows, liveIn(groupId)), pidOf),
  )

/** A listing's text decoded into rows. */
const decodedRows = (text: string) => Effect.fromResult(decodeUtcGroupPs(text))

/** One UTC listing with groups, decoded. */
const listedRows = Effect.flatMap(readProcesses(new UtcZone()), decodedRows)

/** Whether a row is in group `groupId` and not a zombie. */
const liveIn = (groupId: number) => (row: GroupedProcess) =>
  row.pgid === groupId && !row.state.startsWith("Z")

/** A row's pid. */
const pidOf = (row: GroupedProcess) => row.pid

/** Runs `words` with Node on PATH. */
const run = (layout: Layout, words: ReadonlyArray<string>) =>
  cli(layout, words, { env: { PATH: pathOf(layout) } })

const survivedThenInterrupted = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const ready = `${layout.root}/ready`
      configured(layout, ["/bin/sh", "-c", `touch '${ready}'; exec sleep 90`])
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const tl = yield* startedCheck(layout)
      const holder = yield* waitedFor(holderIn(layout), "the holder")
      yield* waitedFor(fileThere(ready), "the command's readiness")
      process.kill(holder.holderPid, "SIGKILL")
      tl.kill("SIGKILL")
      yield* Effect.sleep(1_000)
      const survivors = yield* liveMembers(holder.holderPid)
      expect(survivors.length).toBeGreaterThan(0)
      expect(survivors).not.toContain(holder.holderPid)
      const before = yield* loggedEvents(layout)
      const refused = yield* run(layout, ["check"])
      expect([refused.status, refused.out]).toEqual([1, []])
      expect(refused.err.join("\n")).toContain("CheckStillRunning")
      expect(yield* loggedEvents(layout)).toEqual(before)
      const running = yield* run(layout, ["status"])
      expect(running.out.join("\n")).toContain('"inProgress"')
      const waiting = yield* run(layout, [
        "await",
        holder.opId,
        "--timeout",
        "2",
      ])
      expect(waiting.status).toBe(1)
      expect(waiting.err.join("\n")).toContain("AwaitTimedOut")
      process.kill(-holder.holderPid, "SIGKILL")
      yield* Effect.sleep(1_000)
      expect(yield* liveMembers(holder.holderPid)).toEqual([])
      const settled = yield* run(layout, ["status"])
      expect(settled.out.join("\n")).toContain('"Interrupted"')
      const awaited = yield* run(layout, ["await", holder.opId])
      expect(awaited.status).toBe(0)
      expect(awaited.out.join("\n")).toContain('"Interrupted"')
      const leftover = `${layout.state}/checks/${holder.opId}`
      expect(existsSync(leftover)).toBe(true)
      const cleanedFirst = `${layout.root}/cleaned-first`
      configured(layout, goneAtRun(leftover, cleanedFirst))
      const next = yield* run(layout, ["check"])
      expect(next.status).toBe(0)
      expect(existsSync(cleanedFirst)).toBe(true)
      expect(existsSync(leftover)).toBe(false)
      const ended = yield* decodeResult(next.out.join("\n"))
      expect(ended.outcome).toMatchObject({ _tag: "Passed" })
    }),
  )

const endedLeftover = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      configured(layout, [
        "/bin/sh",
        "-c",
        "mkdir -p locked/inner && touch locked/inner/f && chmod 500 locked",
      ])
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const kept = yield* run(layout, ["check"])
      expect(kept.status).toBe(0)
      expect(kept.err.join("\n")).toContain("check directory not removed")
      const ended = yield* decodeResult(kept.out.join("\n"))
      const leftover = `${layout.state}/checks/${ended.opId}`
      expect(existsSync(leftover)).toBe(true)
      chmodSync(`${leftover}/tree/locked`, 0o700)
      const cleanedFirst = `${layout.root}/cleaned-first`
      configured(layout, goneAtRun(leftover, cleanedFirst))
      const again = yield* run(layout, ["check", "--again"])
      expect(again.status).toBe(0)
      expect(existsSync(cleanedFirst)).toBe(true)
      expect(existsSync(leftover)).toBe(false)
    }),
  )

// The processes run on the real clock, so this is live.
describe("a check whose tl was killed (C8, dogfood-26 ruling 5)", () => {
  it.live(
    "stays running while its group lives, then reads as interrupted",
    survivedThenInterrupted,
    c8Millis,
  )

  it.live(
    "leaves an ended check's directory for the next check to remove first",
    endedLeftover,
    c8Millis,
  )
})
