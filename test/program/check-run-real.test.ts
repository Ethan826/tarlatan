// A real `tl check` run (dogfood-26 ruling 4), through Program with the
// real export and `tl-test`'s real holder under Node, in a scratch
// repository whose kept tree differs from HEAD (HEAD is an empty commit;
// the implementation added `greeting.txt`, and a logged change added a
// `.gitignore` naming `ignored.log`, which the worktree also holds). The
// export holds the kept tree's files, no `.git` and no ignored file; the
// worktree's own index is unchanged; the environment has no `GIT_*`, the
// check's own `TMPDIR` and the owner's `HOME`; stdin is at its end; setup
// runs first; `false`, a command past its limit, a signaled one, a missing
// executable and a stopping one give their endings, and a command after
// the stop never runs; the check prints `NotRun(TimedOut)` while its
// appended `CheckEnded` holds `Failed` (dogfood-35); outputs are published
// with their digests; and the check's directory is gone. Counterexample:
// an export of HEAD or of the worktree.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import {
  CheckCommandRecorded,
  CheckEnded,
} from "../../src/domain/check-events.ts"
import { type ChecksSetting, Failed } from "../../src/domain/check-endings.ts"
import { changed } from "./change-steps.ts"
import {
  afterWaivedImplement,
  checkContextOf,
  checked,
  realRunEntry,
} from "./check-harness.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The bound on a real run here: setup and seven commands with graces. */
const realRunMillis = 120_000

/** A command named `name` running `argv` within 30 seconds. */
const command = (name: string, argv: readonly [string, ...Array<string>]) => ({
  name,
  argv,
  timeoutSeconds: 30,
  stopOnFailure: false,
})

/** What the `env` command records in the probe directory. */
const recording =
  'echo env >> "$PROBE/order"; env > "$PROBE/env"; ' +
  'cat > "$PROBE/stdin"; ls -A > "$PROBE/files"; ' +
  'cat greeting.txt > "$PROBE/marker"; printf out'

/** Setup, then seven commands, a stopping one before the last. */
const checks: ChecksSetting = {
  setup: Option.some({
    argv: ["sh", "-c", 'echo setup >> "$PROBE/order"'],
    timeoutSeconds: 30,
  }),
  commands: [
    command("env", ["sh", "-c", recording]),
    command("fails", ["false"]),
    { ...command("slow", ["sleep", "30"]), timeoutSeconds: 1 },
    command("signaled", ["sh", "-c", "kill -USR1 $$"]),
    command("missing", ["/nonexistent/tarlatan-check-program"]),
    { ...command("stops", ["false"]), stopOnFailure: true },
    command("after", ["sh", "-c", 'echo after >> "$PROBE/order"']),
  ],
}

/** The probe directory the commands record in. */
const probeOf = (harness: Harness) => `${harness.dir}/probe`

/** A probe file's text. */
const probed = (harness: Harness, name: string) =>
  readFileSync(`${probeOf(harness)}/${name}`, "utf8")

/** The worktree's own index's bytes, or none when it has no index. */
const indexOf = (harness: Harness) =>
  existsSync(`${harness.worktree.gitDir}/index`)
    ? Option.some(
        Uint8Array.from(readFileSync(`${harness.worktree.gitDir}/index`)),
      )
    : Option.none()

const realRun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterWaivedImplement(harness)
    writeFileSync(`${harness.worktree.path}/.gitignore`, "ignored.log\n")
    writeFileSync(`${harness.worktree.path}/ignored.log`, "ignored\n")
    yield* changed(harness)
    mkdirSync(probeOf(harness))
    const index = indexOf(harness)
    const context = checkContextOf(harness, Option.some(checks), {
      runEntry: realRunEntry,
      parentEnvironment: {
        PATH: "/usr/bin:/bin",
        HOME: "/home/owner",
        GIT_DIR: "/elsewhere",
        PROBE: probeOf(harness),
      },
    })
    const result = yield* checked(context)
    expect(result.outcome).toMatchObject({ _tag: "NotRun", reason: "TimedOut" })
    const ends = yield* eventsWhere(harness, Schema.is(CheckEnded))
    expect(ends.map((ended) => ended.outcome)).toEqual([new Failed()])
    expect(result.commands).toMatchObject([
      { name: "setup", ending: { _tag: "Exited", code: 0 } },
      { name: "env", ending: { _tag: "Exited", code: 0 } },
      { name: "fails", ending: { _tag: "Exited", code: 1 } },
      { name: "slow", ending: { _tag: "TimedOut" } },
      { name: "signaled", ending: { _tag: "Signaled", signal: "SIGUSR1" } },
      { name: "missing", ending: { _tag: "NotStarted" }, durationMs: 0 },
      { name: "stops", ending: { _tag: "Exited", code: 1 } },
      { name: "after", ending: { _tag: "Skipped" }, durationMs: 0 },
    ])
    expect(probed(harness, "order")).toBe("setup\nenv\n")
    expect(probed(harness, "marker")).toBe("Hello, world.\n")
    expect(probed(harness, "files").split("\n").sort()).toEqual(
      ["", ".gitignore", "greeting.txt"].sort(),
    )
    expect(probed(harness, "stdin")).toBe("")
    const env = probed(harness, "env").split("\n")
    expect(env.filter((line) => line.startsWith("GIT_"))).toEqual([])
    const checkDir = `${harness.dir}/checks/${result.opId}`
    expect(env).toContain(`TMPDIR=${checkDir}/tmp`)
    expect(env).toContain("HOME=/home/owner")
    expect(existsSync(checkDir)).toBe(false)
    expect(indexOf(harness)).toEqual(index)
    const records = yield* eventsWhere(harness, Schema.is(CheckCommandRecorded))
    const envRecord = yield* Effect.fromOption(recordNamed(records, "env"))
    const outputFile = Option.getOrElse(envRecord.outputFile, () => "")
    expect(readFileSync(outputFile, "utf8")).toBe("out")
    expect(envRecord.outputDigest).toEqual(
      Option.some(createHash("sha256").update("out").digest("hex")),
    )
    const after = yield* Effect.fromOption(recordNamed(records, "after"))
    expect(after.outputFile).toEqual(Option.none())
  })

/** The record of the entry named `name`, if any. */
const recordNamed = (
  records: ReadonlyArray<CheckCommandRecorded>,
  name: string,
) => Arr.findFirst(records, (record) => record.name === name)

// The holder's limits and graces run on the real clock, so this is live.
describe("a real check run (dogfood-26 ruling 4)", () => {
  it.live(
    "exports the kept tree and records every ending",
    () => withHarness({ repository: true }, realRun),
    realRunMillis,
  )
})
