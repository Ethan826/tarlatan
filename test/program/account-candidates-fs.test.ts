// Production's reads of the state directory for findings copies
// (dogfood-40b2 ruling 1; task review F2; new behavior), on a real
// directory: a link whose name qualifies, leading to a file that holds the
// approved bytes, is not followed; a FIFO whose name qualifies is never
// opened, so the account neither blocks nor reads it (a late writer opens
// it after a pause, so a read blocked on it would end and show); a
// candidate the account may not read is a problem naming its path and the
// error; a regular candidate is read. Counterexamples: following the link;
// blocking on, or reading, the FIFO; a read failure ignored.
import { describe, expect, it } from "@effect/vitest"
import { Effect, HashMap, Option } from "effect"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  copyWithDigest,
  foundCopies,
} from "../../src/program/account-copies.ts"
import { readRegularFile } from "../../src/runtime/regular-file-read.ts"
import {
  listNames,
  regularFileAt,
} from "../../src/runtime/state-directory-read.ts"
import { digestOf, utf8 } from "./account-copy-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"

/** Production's state-directory reads. */
const productionFiles = { listNames, regularFileAt, readRegularFile }

/** How long the late writer waits before it opens the FIFO, in seconds. */
const writerDelaySeconds = 2

/** Opens the FIFO at `$1` read-write after the delay, then exits. */
const lateWriter =
  `(sleep ${String(writerDelaySeconds)}; exec 3<>"$1") ` +
  ">/dev/null 2>&1 </dev/null &"

/** No permission for anyone. */
const noAccess = 0o000

/** Owner read and write. */
const ownerAccess = 0o600

/** The bytes the link leads to: the approved copy. */
const approved = utf8("Fix F1.\n")

/** The bytes of the plain candidate. */
const plain = utf8("A plain copy.\n")

/** Makes a FIFO at `path` and starts the late writer on it. */
const fifoAt = (path: string) => {
  const made = spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" })
  expect(made.status).toBe(0)
  const started = spawnSync("/bin/sh", ["-c", lateWriter, "sh", path], {
    encoding: "utf8",
  })
  expect(started.status).toBe(0)
}

/** The state directory of the case, under `dir`. */
const stateIn = (dir: string) => {
  const state = `${dir}/state`
  mkdirSync(state, 0o700)
  mkdirSync(`${dir}/elsewhere`, 0o700)
  writeFileSync(`${dir}/elsewhere/copy.md`, approved)
  symlinkSync(`${dir}/elsewhere/copy.md`, `${state}/s-acct.op-2.findings.md`)
  fifoAt(`${state}/s-acct.findings-1.md`)
  writeFileSync(`${state}/s-acct.locked-findings.md`, utf8("locked\n"))
  chmodSync(`${state}/s-acct.locked-findings.md`, noAccess)
  writeFileSync(`${state}/s-acct.round1-findings.md`, plain)
  return state
}

const readsOnlyRegularFiles = (dir: string) =>
  Effect.gen(function* () {
    const state = stateIn(dir)
    const found = yield* foundCopies(productionFiles, state)
    expect(HashMap.size(found.byDigest)).toBe(1)
    expect(copyWithDigest(found, digestOf(approved))).toEqual(Option.none())
    const taken = copyWithDigest(found, digestOf(plain))
    expect(Option.isSome(taken)).toBe(true)
    expect(Option.map(taken, (copy) => copy.path)).toEqual(
      Option.some(`${state}/s-acct.round1-findings.md`),
    )
    // The reader may hand back a Buffer: compare the bytes, not the type.
    const bytes = Option.map(taken, (copy) => Array.from(copy.bytes))
    expect(bytes).toEqual(Option.some(Array.from(plain)))
    expect(found.problems).toHaveLength(1)
    expect(found.problems[0]).toMatchObject({
      path: `${state}/s-acct.locked-findings.md`,
    })
    expect(found.problems[0]?.detail).toMatch(/EACCES|permission/i)
    chmodSync(`${state}/s-acct.locked-findings.md`, ownerAccess)
  })

/** Runs `use` on a fresh directory, and removes it afterwards. */
const withDir = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-candidates-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("tl account's state-directory reads in production", () => {
  it.live(
    "follows no link, opens no FIFO, and names an unreadable file",
    () => withDir(readsOnlyRegularFiles),
    endToEndMillis,
  )
})
