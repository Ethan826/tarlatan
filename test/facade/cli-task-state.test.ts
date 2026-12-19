// `task review` and `task status` through the CLI's `main`, as the owner
// runs them (dogfood-17 correction 1). F1: a task review whose task is
// missing, or whose include is a FIFO, is refused before the production
// context is built, so on first use it creates no state directory, no
// ledger directory, no binding, no git home and no store; a `task review`
// that built `production` first would leave the state directory behind.
// F7: `task status` reads only the configuration, the log and the files,
// so a shared ledger that is not a database, which fails `status`, does
// not hide the task's history. Correction 2, F4: with no project log,
// `task status` still shows the task path and what is there now.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect } from "effect"
import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { Clients } from "../../src/domain/clients.ts"
import {
  LogPosition,
  TaskReviewIntended,
  WorktreeClean,
} from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { main } from "../../src/facade/cli.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { capturing } from "../program/production-harness-run.ts"
import { filesOf } from "./state-snapshot.ts"

/** An environment in which no client binary can be found. */
const noClients = { PATH: "/nonexistent-tarlatan-path" }

/** How long the stores here wait for a lock, in milliseconds. */
const busyMillis = 50

/** The exit status of a command that failed. */
const failedStatus = 1

/** Writes a configuration whose state directory is `<dir>/state` and ledger
 * directory `<dir>/ledger`; returns its path. */
const configIn = (dir: string) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir: `${dir}/state`,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: {
      [Clients.Claude]: "2.1.328 (Claude Code)",
      [Clients.Codex]: "codex-cli 0.170.0",
    },
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

const withDirectory = <A, E, R>(use: (dir: string) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-task-cli-`)),
    ),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** Runs `main` with `words` after `--config`, keeping what it prints. */
const run = (config: string, words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", config, ...words], noClients),
      Console.Console,
      capturing(out, err),
    )
    return { status, text: Arr.join(out, "\n"), err: Arr.join(err, "\n") }
  })

const missingTaskCreatesNothing = (dir: string) =>
  Effect.gen(function* () {
    const config = configIn(dir)
    const before = filesOf(dir)
    const result = yield* run(config, ["task", "review", `${dir}/absent.md`])
    expect(result.status).toBe(failedStatus)
    expect(result.err).toContain("NotARegularFile")
    expect(filesOf(dir)).toEqual(before)
  })

const fifoIncludeCreatesNothing = (dir: string) =>
  Effect.gen(function* () {
    const config = configIn(dir)
    writeFileSync(`${dir}/task.md`, "Add a greeting.\n")
    expect(
      spawnSync("/usr/bin/mkfifo", [`${dir}/fifo`], { encoding: "utf8" })
        .status,
    ).toBe(0)
    const before = filesOf(dir)
    const result = yield* run(config, [
      "task",
      "review",
      `${dir}/task.md`,
      "--include",
      `${dir}/fifo`,
    ])
    expect(result.status).toBe(failedStatus)
    expect(result.err).toContain("NotARegularFile")
    expect(filesOf(dir)).toEqual(before)
  })

describe("task review through main", () => {
  it.effect("refuses a missing task file before creating any state", () =>
    withDirectory(missingTaskCreatesNothing),
  )
  it.effect("refuses a FIFO include before creating any state", () =>
    withDirectory(fifoIncludeCreatesNothing),
  )
})

/** An operation id for the planted review. */
const plantedOpId = OpId.make("op-planted")

/** A log in `<dir>/state` holding an intended task review of `taskPath`. */
const plantedReview = (dir: string, taskPath: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      mkdirSync(`${dir}/state`)
      const log = yield* openProjectLog(`${dir}/state/log.sqlite`, busyMillis)
      const stem = `${dir}/state/task-review.${plantedOpId}`
      const intended = new TaskReviewIntended({
        opId: plantedOpId,
        taskPath,
        taskCopy: `${stem}.task.md`,
        taskSha256: Sha256.make("a".repeat(64)),
        includes: [],
        headRevision: Revision.make("b".repeat(40)),
        worktree: new WorktreeClean(),
        client: Clients.Codex,
        brief: {
          path: `${stem}.brief.md`,
          sha256: Sha256.make("c".repeat(64)),
        },
      })
      yield* log.append(LogPosition.make(0), [intended])
    }),
  )

const historyDespiteLedger = (dir: string) =>
  Effect.gen(function* () {
    const config = configIn(dir)
    const taskPath = `${dir}/task.md`
    writeFileSync(taskPath, "Add a greeting.\n")
    yield* plantedReview(dir, taskPath)
    mkdirSync(`${dir}/ledger`)
    writeFileSync(
      `${dir}/ledger/ledger.sqlite`,
      "this is not a database, only text long enough to be read as one",
    )
    expect((yield* run(config, ["status"])).status).toBe(failedStatus)
    const result = yield* run(config, ["task", "status", taskPath])
    expect([result.status, result.err]).toEqual([0, ""])
    expect(result.text).toContain(`task: ${taskPath}`)
    expect(result.text.split("\n")).toContain(
      `  review ${plantedOpId} codex incomplete launch not recorded ` +
        `head ${"b".repeat(40)}`,
    )
  })

/**
 * Correction 2, finding F4: with no project log, `task status` still
 * names the task path and what is there now, in text and in JSON, both
 * for a task file that exists, with its digest, and for one that does not,
 * marked absent. A report that stopped at the missing log shows neither.
 */
const currentWithoutLog = (dir: string) =>
  Effect.gen(function* () {
    const config = configIn(dir)
    const taskPath = `${dir}/task.md`
    writeFileSync(taskPath, "Add a greeting.\n")
    const digest = sha256Of(readFileSync(taskPath))
    const text = yield* run(config, ["task", "status", taskPath])
    expect([text.status, text.err]).toEqual([0, ""])
    expect(text.text).toContain(
      `state: missing; no project log at ${dir}/state/log.sqlite`,
    )
    expect(text.text).toContain(`task: ${taskPath}`)
    expect(text.text).toContain(`now: ${digest}`)
    expect(text.text).toContain(`digest ${digest} current`)
    const json = yield* run(config, ["task", "status", taskPath, "--json"])
    expect([json.status, json.err]).toEqual([0, ""])
    expect(JSON.parse(json.text)).toMatchObject({
      _tag: "TaskStatusStateMissing",
      report: {
        taskPath,
        now: { _tag: "TaskFilePresent", sha256: digest },
        digests: [{ sha256: digest, current: true }],
      },
    })
    expect(existsSync(`${dir}/state`)).toBe(false)
  })

const absentWithoutLog = (dir: string) =>
  Effect.gen(function* () {
    const config = configIn(dir)
    const taskPath = `${dir}/absent.md`
    const text = yield* run(config, ["task", "status", taskPath])
    expect([text.status, text.err]).toEqual([0, ""])
    expect(text.text).toContain(`task: ${taskPath}`)
    expect(text.text).toContain("now: absent")
    const json = yield* run(config, ["task", "status", taskPath, "--json"])
    expect(JSON.parse(json.text)).toMatchObject({
      _tag: "TaskStatusStateMissing",
      report: { taskPath, now: { _tag: "TaskFileAbsent" }, digests: [] },
    })
    expect(existsSync(`${dir}/state`)).toBe(false)
  })

describe("task status through main", () => {
  it.effect("reports the history when the shared ledger cannot be read", () =>
    withDirectory(historyDespiteLedger),
  )
  it.effect(
    "shows an existing task's path and digest with no project log",
    () => withDirectory(currentWithoutLog),
  )
  it.effect("shows a missing task's path as absent with no project log", () =>
    withDirectory(absentWithoutLog),
  )
})
