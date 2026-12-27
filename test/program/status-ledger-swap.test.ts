// Fact 13, a swap between inspection and read (dogfood-54 ruling 9; F5 of
// review my65rq5m-kr97d1). Over a real state directory read through the
// production reads `tl account` makes (`accountStateFiles`), correction 3's
// copy is a regular file when the production `regularFileAt` inspects it,
// and is replaced, right after it answers, by a FIFO or by a link to the
// same bytes. `status` and `next` neither block on the FIFO nor follow the
// link: each names the copy as a problem, gone since it was listed, and F1
// reads as it does with no copy at all. A read that blocked would hang the
// run, so the test has a time limit. Counterexample: a safe inspection
// followed by a plain open.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { CandidateUnreadable } from "../../src/domain/account-justification.ts"
import { NextSummary } from "../../src/domain/next.ts"
import type { AccountStateFiles } from "../../src/program/account-copies.ts"
import { goneSinceListed } from "../../src/program/account-copies.ts"
import { accountStateFiles } from "../../src/program/production-account.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { status } from "../../src/program/status.ts"
import { copyName } from "./account-ledger-fixtures.ts"
import { answersF1, correction3, review2 } from "./account-ledger-sessions.ts"
import { implemented } from "./account-trees.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { statusFiles } from "./status-ledger-directory.ts"
import { ledgerContext, nextOver } from "./status-ledger-run.ts"

/** How long a run may take before a blocked read fails the test. */
const testMillis = 20_000

/** The session after correction 3 answered F1 of review 2. */
const corrected = [...implemented, ...review2(), ...correction3()]

/** What replaces the copy once it has been inspected. */
type Swap = "fifo" | "link"

/** A fresh state directory, removed after `use`. */
const inDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-ledger-swap-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** `path` replaced by a FIFO or by a link to `target`. */
const replace = (path: string, swap: Swap, target: string) => {
  rmSync(path, { recursive: false, force: true })
  if (swap === "link") {
    symlinkSync(target, path)
  } else {
    const made = spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" })
    expect(made.status).toBe(0)
  }
}

/**
 * The production reads, the copy at `path` replaced by `swap` each time
 * after the production `regularFileAt` has judged it.
 */
const swapping = (
  path: string,
  swap: Swap,
  target: string,
): AccountStateFiles => ({
  ...accountStateFiles,
  regularFileAt: (inspected) =>
    Effect.tap(accountStateFiles.regularFileAt(inspected), () =>
      Effect.sync(() => {
        if (inspected === path) replace(path, swap, target)
      }),
    ),
})

/** `harness`'s status context whose ledger reads `dir` through `files`. */
const contextOver = (
  harness: Harness,
  dir: string,
  files: AccountStateFiles,
): StatusContext => {
  const base = ledgerContext(harness, corrected, statusFiles({}))
  return {
    ...base,
    capabilities: {
      ...base.capabilities,
      stateDirectory: { files, stateDir: dir },
    },
  }
}

/** The ledger `status` shows over `context`. */
const statusLedger = (context: StatusContext) =>
  Effect.map(status(context), (report) => report.findingLedger)

/** The ledger `next` shows over `context`. */
const nextLedger = (context: StatusContext) =>
  Effect.flatMap(nextOver(context, statusFiles({})), (summary) =>
    Schema.is(NextSummary)(summary)
      ? Effect.succeed(summary.findingLedger)
      : Effect.die("next found no state"),
  )

/** Each command's ledger, by the command's name. */
const ledgerOf = { status: statusLedger, next: nextLedger }

const swappedAfterInspection =
  (swap: Swap, command: keyof typeof ledgerOf) => (harness: Harness) =>
    inDirectory((dir) =>
      Effect.gen(function* () {
        const path = `${dir}/${copyName(answersF1)}`
        const target = `${dir}/elsewhere.md`
        writeFileSync(target, answersF1)
        const without = yield* ledgerOf[command](
          contextOver(harness, dir, accountStateFiles),
        )
        writeFileSync(path, answersF1)
        const files = swapping(path, swap, target)
        const seen = yield* ledgerOf[command](contextOver(harness, dir, files))
        expect(seen.problems).toEqual([
          new CandidateUnreadable({ path, detail: goneSinceListed }),
        ])
        expect(seen.entries).toEqual(without.entries)
        expect(without.problems).toEqual([])
      }),
    )

/** Each swap and each command. */
const cases = [
  ["fifo", "status"],
  ["fifo", "next"],
  ["link", "status"],
  ["link", "next"],
] as const

describe("a copy swapped after its inspection", () => {
  it.effect.each(cases)(
    "a %s swapped in is neither read nor followed by %s",
    ([swap, command]) => withHarness({}, swappedAfterInspection(swap, command)),
    testMillis,
  )
})
