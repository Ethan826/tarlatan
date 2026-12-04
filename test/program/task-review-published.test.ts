// `task review` (dogfood-17 owner ruling 3) through the Program over the
// session harness with the fake Codex: every write in its exact order, the
// three events with every field, the brief and the digest taken from the
// copy even when the task file is edited as the copy is published and
// again while Codex runs, findings present exactly when the outcome is
// usable (a Codex usage-limit cutoff is `Unclassified`, with no findings
// and no draft), and each refusal, a task holding a NUL included, before
// anything is published or appended (dogfood-17 correction 1). A review
// while a session is open leaves the session's state and line as they were.

// `task review` through the Program over the session harness with the fake
// Codex, on what it publishes: every task review file (the copies, brief, raw
// output, final message with staging files, handoff, draft and rollout copy)
// is mode 0600 under umask 022 (dogfood-17 correction 3, finding F4), and a
// Codex killed before it wrote a final message, with its staging file left or
// removed, records an empty final message with its digest (finding F5).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { chmodSync, lstatSync, readFileSync, rmSync } from "node:fs"
import { Crashed } from "../../src/domain/outcomes.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import { type ClientScript, killedBy } from "../fixtures/clients/fake-client.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { reviewedTask, taskReviewFileNames } from "./task-review-fixtures.ts"
import { includeIn, lastRecord } from "./task-review-main-fixtures.ts"

/** The permission bits of st_mode. */
const permissionBits = 0o777

/** The mode of a file only its owner may read or write. */
const ownerOnly = 0o600

/**
 * The usual umask, under which a file created with the default mode is 0644,
 * readable by every local user.
 */
const usualUmask = 0o022

/** The permission bits of the entry at `path`, without following a link. */
const modeOf = (path: string) => lstatSync(path).mode & permissionBits

/**
 * Runs `effect` with the process umask set to `mask`, restoring the previous
 * umask afterwards.
 */
const underUmask = <A, E>(mask: number, effect: Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => process.umask(mask)),
    () => effect,
    (previous) =>
      Effect.sync(() => {
        process.umask(previous)
      }),
  )

/**
 * Correction 3, finding F4: a task and an include only their owner may
 * read, reviewed under umask 022 with a state directory other users may
 * search. Every task review file, the copies, the brief, the raw output
 * and the final message with their staging files, the handoff, the draft
 * and the rollout copy, is mode 0600. A review that published any of them
 * with the default mode leaves it at 0644 and fails here.
 */
const privateFiles = (harness: Harness) =>
  Effect.gen(function* () {
    const include = includeIn(harness, "design.md", "The design.\n")
    chmodSync(harness.taskFile, ownerOnly)
    chmodSync(include, ownerOnly)
    chmodSync(harness.dir, openDirectoryMode)
    const recorded = yield* underUmask(
      usualUmask,
      reviewedTask(harness, findings.codexReviewFindings, harness.taskFile, [
        include,
      ]),
    )
    const stem = `task-review.${recorded.opId}`
    const names = taskReviewFileNames(harness)
    expect([...names].sort()).toEqual(
      [
        "brief.md",
        "findings-draft.md",
        "handoff.md",
        "include-1",
        "last-message.txt",
        "last-message.txt.streaming",
        "raw.jsonl",
        "raw.jsonl.streaming",
        "rollout.jsonl",
        "task.md",
      ].map((kind) => `${stem}.${kind}`),
    )
    expect(
      Arr.filter(
        names,
        (name) => modeOf(`${harness.dir}/${name}`) !== ownerOnly,
      ),
    ).toEqual([])
  })

/** A state directory's mode that lets every local user list and search it. */
const openDirectoryMode = 0o755

/**
 * The argument of the fake Codex's argv after `--output-last-message`: where it
 * writes its final message.
 */
const stagingOf = (argv: ReadonlyArray<string>) =>
  argv[argv.indexOf("--output-last-message") + 1] ?? ""

/**
 * Correction 3, finding F5: Codex killed before it wrote a final message,
 * once leaving its staging file as the review made it and once having
 * removed it. Either way the record names the published final message,
 * empty, with its digest, beside an empty handoff.
 */
const crashWithoutMessage = (removeStaging: boolean) => (harness: Harness) =>
  Effect.gen(function* () {
    const silent: ClientScript = {
      lines: codexReviewClean.lines,
      exit: killedBy("SIGKILL"),
      alongside: (launch) => {
        if (removeStaging)
          rmSync(stagingOf(launch.argv), { recursive: false, force: false })
      },
    }
    const recorded = yield* reviewedTask(harness, silent)
    const path = `${harness.dir}/task-review.${recorded.opId}.last-message.txt`
    expect(recorded.outcome).toEqual(new Crashed({ signal: "SIGKILL" }))
    expect(recorded.files.lastMessage).toEqual({
      path,
      sha256: Sha256.make(sha256Of(new Uint8Array())),
    })
    expect(readFileSync(path, "utf8")).toBe("")
    expect(readFileSync(recorded.files.handoff.path, "utf8")).toBe("")
    expect(yield* lastRecord(harness)).toEqual(recorded)
  })

describe("task review", () => {
  it.effect(
    "publishes every task review file at mode 0600 under umask 022",
    () => withHarness({}, privateFiles),
  )
  it.effect(
    "records an empty final message when Codex crashes before writing one",
    () => withHarness({}, crashWithoutMessage(false)),
  )
  it.effect(
    "records an empty final message when Codex crashes after removing " +
      "its staging file",
    () => withHarness({}, crashWithoutMessage(true)),
  )
})
