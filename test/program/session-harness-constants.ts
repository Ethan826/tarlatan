// Constants of the session harness: the repository root, the project, the head,
// the client pins, the busy and mono clocks and the first reading.
import { Option } from "effect"
import { realpathSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { BootId } from "../../src/domain/clock.ts"
import { ProjectId } from "../../src/domain/ids.ts"
import { ReadingRow } from "../../src/domain/ledger-rows.ts"
import { Windows } from "../../src/domain/window.ts"
import { madeUpHead } from "./session-worktree.ts"

/**
 * This checkout's root, the running tarlatan's own, which holds
 * `src/facade/tl-test.ts`.
 */
export const repositoryRoot = realpathSync(`${import.meta.dirname}/../..`)

export const project = ProjectId.make("alpha")

export const head = madeUpHead

export const pins = {
  [Clients.Claude]: "2.1.328 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}

export const busyMillis = 50

const boot = BootId.make("boot-a")

const minuteMicros = 60_000_000

export const nowMono = { bootId: boot, micros: 30 * minuteMicros }

/**
 * The time budget, in milliseconds, of every test over
 * `withHarness({ repository: true })` (dogfood-6e, owner ruling of
 * 2026-11-27). These tests claim nothing about speed; they run real git
 * one command after another, and under a load average of 75 to 200 four
 * such tests passed vitest's 5,000 ms default.
 *
 * What it bounds, counted from the code: since dogfood-8 the longest test
 * of this kind is kept-snapshots' "keep every attempt's start and end and
 * the open", which makes 239 git starts and no `ps` (the harness's
 * process listing is faked); handoff-refusals' "a third correction is
 * refused", the longest before, now makes 225. Its harness makes the
 * repository and the worktree with 11 (`init`, two `config`, two commits,
 * `add`, `rev-parse`, `worktree add` and three `rev-parse`). A snapshot
 * taken and kept by the keeper is 16: the attribute check of the base (3:
 * `ls-tree`, two `config`; the tree holds no `.gitattributes`, so no
 * `cat-file`), the snapshot (7: `rev-parse --show-object-format`, the
 * preflight's `ls-tree` and `ls-files`, `read-tree`, `add`, `write-tree`,
 * `ls-tree`; the worktree has no subdirectory, so no `check-ignore`), the
 * candidate's attribute check (3), then `symbolic-ref`, `commit-tree`
 * and `update-ref` (the digest of `info/exclude` is a file read). So
 * `session open` makes 16 and `implement` 33 (its start, its end and,
 * since Codex editing's D2, the protected-path check's `diff-tree`);
 * each review makes the handoff's 14 (the two attribute checks, the
 * snapshot and `diff-tree`), the 3 that keep its snapshot as its start
 * and 16 for its end, 33; each clean correction 13 + 3 + 16 + 1 = 33.
 * Three reviews and two corrections: 11 + 16 + 33 + 3 × 33 + 2 × 33 =
 * 225; the third correction is refused before any git. The kept-snapshots
 * test runs the same commands with a clean third review and no refusal
 * (225), then one `for-each-ref` and a `git log` for each of its 13
 * refs. Besides those, six fake client launches, which start no process.
 * Idle duration before dogfood-8: 1,384 ms for the 79 starts the longest
 * test made then, measured by the coordinator on 2026-11-28 at a load
 * average of about 3; at most 14,929 ms under load averages of 39 to
 * 145. The 239 starts are not yet measured; in proportion they would take
 * about 45,000 ms under that load. The same value as `endToEndMillis`,
 * the ceiling (production-harness-clients.ts).
 */
export const repositoryHarnessMillis = 60_000

/**
 * The pid the harness gives as the launching `tl` process's own
 * (dogfood-21): no process of the harness's empty listing has it, so a
 * launch records its `LauncherRecorded` without a start.
 */
export const launcherPid = 4242

/**
 * The harness's process listing, in either zone: the header of `ps -A -o
 * pid,pgid,stat,lstart,command` with no process under it.
 */
export const emptyListing =
  "  PID  PGID STAT STARTED                      COMMAND\n"

/** A fresh Claude reading at 10 percent with an hour left. */
export const reading = (window: (typeof Windows)[keyof typeof Windows]) =>
  new ReadingRow({
    provider: Clients.Claude,
    window,
    usedPercent: 10,
    resetsAt: Option.some(3_600_000),
    observedAt: 0,
    observedMono: Option.some({ bootId: boot, micros: 29 * minuteMicros }),
    source: "claudeRateLimitEvent",
  })
