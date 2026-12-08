// The variations dogfood-28's tests of `next` in the command's order make
// to the session harness (rulings 2 to 4): the Codex pin, a worktree check
// that judges the worktree unready, the Codex home and its login, and
// close's HEAD read, counted or failing. Split from next-order-fixtures.ts.
import { Effect, Option } from "effect"
import { chmodSync, rmSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../../src/domain/worktree-errors.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import type {
  ReadSessionHead,
  StatusContext,
} from "../../src/program/status-context.ts"
import { privateMode, standInLogin } from "./codex-home-fixtures.ts"
import { type Harness } from "./session-harness-types.ts"

/** A Codex pin that no profile was verified on. */
export const unverifiedPin = "codex-cli 0.171.0"

/** A HEAD read that git itself failed, as close keeps it. */
export const gitFailed = new GitCommandFailed({
  args: ["rev-parse", "HEAD"],
  exitCode: Option.none(),
  stderr: "injected",
})

/** A HEAD read whose output is not one revision. */
export const gitUndecodable = new GitOutputUndecodable({
  args: ["rev-parse", "HEAD"],
  reason: "injected",
})

/** A mode wider than 0700, which the Codex home's judgment refuses. */
const widerMode = 0o755

/** `harness` with the Codex pin `codex` for its commands and its status. */
export const pinnedTo = (harness: Harness, codex: string): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: {
      ...harness.context.settings,
      pins: { ...harness.context.settings.pins, [Clients.Codex]: codex },
    },
  },
  status: {
    ...harness.status,
    settings: {
      ...harness.status.settings,
      pins: { ...harness.status.settings.pins, [Clients.Codex]: codex },
    },
  },
})

/** A worktree check that judges the worktree unready. */
const unreadyCheck = () =>
  Effect.fail(new WorktreeUnready({ reason: "not locked" }))

/**
 * `harness` whose worktree check judges the worktree unready, for its
 * commands and its status: a refusal of the rules on observations.
 */
export const unready = (harness: Harness): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      checkWorktree: unreadyCheck,
    },
  },
  status: {
    ...harness.status,
    capabilities: {
      ...harness.status.capabilities,
      checkWorktree: unreadyCheck,
    },
  },
})

/** Removes the Codex login, as if the owner never logged in. */
export const loginRemoved = (harness: Harness) =>
  Effect.sync(() => {
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
  })

/** Puts the stand-in Codex login back. */
export const loginRestored = (harness: Harness) =>
  Effect.sync(() => {
    writeFileSync(codexHomePaths(harness.dir).login, standInLogin)
  })

/** Widens `codex-home` to 0755: an unsafe entry that already exists. */
export const homeWidened = (harness: Harness) =>
  Effect.sync(() => {
    chmodSync(codexHomePaths(harness.dir).root, widerMode)
  })

/** Narrows `codex-home` back to 0700. */
export const homeNarrowed = (harness: Harness) =>
  Effect.sync(() => {
    chmodSync(codexHomePaths(harness.dir).root, privateMode)
  })

/** Removes the reviewer's `home/`, a directory a review would create. */
export const userHomeRemoved = (harness: Harness) =>
  Effect.sync(() => {
    rmSync(codexHomePaths(harness.dir).home, { recursive: true, force: false })
  })

/** `read`, each call counted in `calls`. */
const countedRead = (
  calls: { count: number },
  read: ReadSessionHead,
): ReadSessionHead => {
  const counting: ReadSessionHead = (identity) =>
    Effect.suspend(() => {
      calls.count += 1
      return read(identity)
    })
  return counting
}

/**
 * `status` with close's HEAD read counted in `calls` (dogfood-28 ruling 4);
 * no reader stays none.
 */
export const countedHeadReads = (status: StatusContext) => {
  const calls = { count: 0 }
  const counting: StatusContext = {
    ...status,
    capabilities: {
      ...status.capabilities,
      readSessionHead: Option.map(status.capabilities.readSessionHead, (read) =>
        countedRead(calls, read),
      ),
    },
  }
  return { status: counting, calls }
}

/**
 * `harness` whose close reads HEAD with `readHead`, for the command
 * (`handoffGit`) and for `next` (status's `readSessionHead`) alike.
 */
export const readingHeadWith = (
  harness: Harness,
  readHead: ReadSessionHead,
): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      handoffGit: (identity) => ({
        ...harness.context.capabilities.handoffGit(identity),
        readHead: () => readHead(identity),
      }),
    },
  },
  status: {
    ...harness.status,
    capabilities: {
      ...harness.status.capabilities,
      readSessionHead: Option.some(readHead),
    },
  },
})

/**
 * `status` whose worktree check is `check`, for a HEAD status reads apart
 * from close's.
 */
export const statusChecking = (
  status: StatusContext,
  check: StatusContext["capabilities"]["checkWorktree"],
): StatusContext => ({
  ...status,
  capabilities: { ...status.capabilities, checkWorktree: check },
})
