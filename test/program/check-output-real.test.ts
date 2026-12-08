// A check's output and its processes with the real holder (dogfood-26
// rulings 4 and 6): a command that leaves a background child exits 0 and
// the child, still in its group, is ended at the grace after the exit, so
// it never does its later work (checked apart, after the check);
// 2,000,000 bytes, past 1 MiB, and bytes that are not UTF-8 are published
// byte for byte with their digests; and with `--follow` a command's first
// line reaches `show`, decoded leniently, before the command ends, while
// the run's result is still one document. Counterexamples: a truncated or
// re-encoded output; a replay after exit.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import type { ChecksSetting } from "../../src/domain/check-endings.ts"
import { CheckCommandRecorded } from "../../src/domain/check-events.ts"
import {
  afterWaivedImplement,
  checkContextOf,
  checked,
  realRunEntry,
} from "./check-harness.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The bound on a real run here. */
const realRunMillis = 120_000

/** How long the background child waits before its work, in seconds. */
const childDelaySeconds = 3

/** How long the test waits after the check for that work, in ms. */
const afterChildMillis = 5_000

/** The bytes of the large output. */
const largeBytes = 2_000_000

/** A command named `name` running `argv` within 30 seconds. */
const command = (name: string, argv: readonly [string, ...Array<string>]) => ({
  name,
  argv,
  timeoutSeconds: 30,
  stopOnFailure: false,
})

/** The three commands. */
const checks: ChecksSetting = {
  setup: Option.none(),
  commands: [
    command("child", [
      "sh",
      "-c",
      `(sleep ${String(childDelaySeconds)}; touch "$PROBE/child") & exit 0`,
    ]),
    command("large", [
      "sh",
      "-c",
      `head -c ${String(largeBytes)} /dev/zero | tr '\\000' x`,
    ]),
    command("binary", ["printf", "\\377\\376\\000ok"]),
  ],
}

/** The probe directory the commands record in. */
const probeOf = (harness: Harness) => `${harness.dir}/probe`

/** The context of a real run with `PROBE` set. */
const realContext = (harness: Harness, setting: ChecksSetting) =>
  checkContextOf(harness, Option.some(setting), {
    runEntry: realRunEntry,
    parentEnvironment: { PATH: "/usr/bin:/bin", PROBE: probeOf(harness) },
  })

/** The published bytes and digest of the entry named `name`. */
const publishedOf = (harness: Harness, name: string) =>
  Effect.gen(function* () {
    const records = yield* eventsWhere(harness, Schema.is(CheckCommandRecorded))
    const record = yield* Effect.fromOption(
      Arr.findFirst(records, (each) => each.name === name),
    )
    const path = yield* Effect.fromOption(record.outputFile)
    return { bytes: readFileSync(path), digest: record.outputDigest }
  })

/** The SHA-256 of `bytes` as the record keeps it. */
const digestOf = (bytes: Uint8Array) =>
  Option.some(createHash("sha256").update(bytes).digest("hex"))

const outputsKept = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterWaivedImplement(harness)
    mkdirSync(probeOf(harness))
    const result = yield* checked(realContext(harness, checks))
    expect(result.commands).toMatchObject([
      { name: "child", ending: { _tag: "Exited", code: 0 } },
      { name: "large", ending: { _tag: "Exited", code: 0 } },
      { name: "binary", ending: { _tag: "Exited", code: 0 } },
    ])
    const large = yield* publishedOf(harness, "large")
    expect(large.bytes.byteLength).toBe(largeBytes)
    const xs = new TextEncoder().encode("x".repeat(largeBytes))
    expect(large.digest).toEqual(digestOf(xs))
    const binary = yield* publishedOf(harness, "binary")
    const expected = Uint8Array.from([0xff, 0xfe, 0x00, 0x6f, 0x6b])
    expect(Uint8Array.from(binary.bytes)).toEqual(expected)
    expect(binary.digest).toEqual(digestOf(expected))
    yield* Effect.sleep(afterChildMillis)
    expect(existsSync(`${probeOf(harness)}/child`)).toBe(false)
  })

/** One shown line and whether the command had ended when it arrived. */
interface Shown {
  readonly line: string
  readonly ended: boolean
}

/** A command that prints, waits, marks its end, then prints again. */
const slowPrinter: ChecksSetting = {
  setup: Option.none(),
  commands: [
    command("printer", [
      "sh",
      "-c",
      'echo first; printf "\\377\\n"; sleep 2; touch "$PROBE/ended"; ' +
        "echo second",
    ]),
  ],
}

const followed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterWaivedImplement(harness)
    mkdirSync(probeOf(harness))
    const seen: Array<Shown> = []
    const ended = `${probeOf(harness)}/ended`
    const context = checkContextOf(harness, Option.some(slowPrinter), {
      runEntry: realRunEntry,
      parentEnvironment: { PATH: "/usr/bin:/bin", PROBE: probeOf(harness) },
      show: (line) =>
        Effect.sync(() => seen.push({ line, ended: existsSync(ended) })),
    })
    const result = yield* checked(context)
    expect(result.commands).toHaveLength(1)
    expect(seen).toEqual([
      { line: "first", ended: false },
      { line: "�", ended: false },
      { line: "second", ended: true },
    ])
  })

// The holder's limits and graces run on the real clock, so these are live.
describe("a check's output with the real holder (dogfood-26)", () => {
  it.live(
    "ends a background child and keeps large and binary output exactly",
    () => withHarness({ repository: true }, outputsKept),
    realRunMillis,
  )
  it.live(
    "shows each line as it arrives with --follow",
    () => withHarness({ repository: true }, followed),
    realRunMillis,
  )
})
