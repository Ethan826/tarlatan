import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { chmodSync, writeFileSync } from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attributes.ts"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { Waived, WaiverExpired } from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { handoffGitWith } from "../../src/program/handoff-git.ts"
import { checkedHead } from "../../src/program/production.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { worktreeProgramWith } from "../../src/program/worktree.ts"
import { startGit, type StartGit } from "../../src/runtime/git.ts"
import { emptyHome } from "../runtime/git-repo.ts"
import { eventsOf, type Harness } from "./session-harness.ts"
import { append, quotaHold } from "./session-steps.ts"

export const waiverOf: Readonly<Record<Client, WaiverId>> = {
  [Clients.Claude]: WaiverId.make("w-claude"),
  [Clients.Codex]: WaiverId.make("w-codex"),
}

/** No permission bits: the file cannot be read. */
const unreadableMode = 0o000

/** Owner read and write; group and others read. */
const readableMode = 0o644

/** The stderr of a `cat-file` made to fail. */
export const catFileDiagnostic = "fatal: cat-file made to fail\n"

/**
 * Arms `provider`'s waiver under its quota hold, as a command that stopped
 * after batch W leaves it.
 */
export const armed = (harness: Harness, provider: Client) =>
  append(harness, [
    quotaHold(provider),
    new Waived({ provider, waiverId: waiverOf[provider] }),
  ])

/** The `WaiverExpired` events in the log. */
export const expiredOf = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Arr.filter(events, Schema.is(WaiverExpired)),
  )

/** The typed failure `attempt` stopped with, if any. */
export const stopOf = (attempt: Effect.Effect<unknown, unknown>) =>
  Effect.map(Effect.exit(attempt), (exit) =>
    Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined,
  )

/** `harness`'s context with production's startup check, over real git. */
export const checkedOver = (harness: Harness): SessionContext => {
  const startup = {
    worktree: worktreeProgramWith(startGit, noAttributeAllowance)(emptyHome),
    home: emptyHome,
    handoffGit: handoffGitWith(startGit, noAttributeAllowance)(
      emptyHome,
      harness.dir,
    ),
  }
  return {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      checkWorktree: (recorded, base) => checkedHead(startup, recorded, base),
    },
  }
}

/** `harness`'s context whose handoff git runs over `start`. */
export const handoffOver = (
  harness: Harness,
  start: StartGit,
): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    handoffGit: handoffGitWith(start, noAttributeAllowance)(
      emptyHome,
      harness.dir,
    ),
  },
})

/** Real git, except that `cat-file` of `object` exits 128. */
export const catFileFailingFor =
  (object: string): StartGit =>
  (invocation) =>
    Arr.contains(invocation.args, "cat-file") &&
    Arr.contains(invocation.args, object)
      ? Effect.succeed({ exitCode: 128, stdout: "", stderr: catFileDiagnostic })
      : startGit(invocation)

/**
 * Runs `body` with the repository's `info/attributes` present but unreadable,
 * restoring it afterwards.
 */
export const withUnreadableInfo = <A, E>(
  harness: Harness,
  body: Effect.Effect<A, E>,
) => {
  const path = `${harness.worktree.commonDir}/info/attributes`
  return Effect.ensuring(
    Effect.andThen(
      Effect.sync(() => {
        writeFileSync(path, "")
        chmodSync(path, unreadableMode)
      }),
      body,
    ),
    Effect.sync(() => {
      chmodSync(path, readableMode)
    }),
  )
}
