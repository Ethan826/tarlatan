// Types of the session harness: its options and defaults, the harness itself
// and the status read over it.
import { Effect, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { type WorktreeCreated } from "../../src/domain/events.ts"
import { type OpId, Revision } from "../../src/domain/ids.ts"
import {
  type LedgerBusy,
  type LedgerError,
  type LedgerSnapshot,
  type LedgerStore,
} from "../../src/domain/ledger.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { accountStateFiles } from "../../src/program/production-account.ts"
import { type ListKeptRefs } from "../../src/program/snapshot-keeper.ts"
import type {
  ReadSessionHead,
  StatusContext,
} from "../../src/program/status-context.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  type ClientScript,
  type FakeClient,
} from "../fixtures/clients/fake-client.ts"
import { type Injections, type TraceEntry } from "./session-tracing.ts"
import {
  type KeeperCall,
  type RestorerCall,
  type RestorerScript,
  type WalkScript,
} from "./session-harness-fakes.ts"
import { pins } from "./session-harness-constants.ts"
import {
  plainCodexClients,
  type SnapshotScript,
} from "./session-harness-git.ts"
import type { SourcedPolicy } from "../../src/domain/policy-sources.ts"

export interface Harness {
  readonly context: SessionContext
  readonly dir: string
  readonly taskFile: string
  readonly trace: Array<TraceEntry>
  readonly shown: Array<string>
  /**
   * Every op a launch announced once its intent was appended (dogfood-19
   * owner ruling 3), in order.
   */
  readonly announced: Array<OpId>
  /**
   * Every warning line the command gave the owner (dogfood-11 ruling 8), in
   * order.
   */
  readonly warned: Array<string>
  readonly client: FakeClient
  readonly inject: Injections
  readonly worktree: WorktreeCreated
  /** The worktree's HEAD the check reports, which a session opens at. */
  readonly base: Revision
  /** Every git command the handoff ran, in order. */
  readonly gitCalls: Array<GitInvocation>
  /**
   * Every call the made-up worktree's fake keeper received, in order; empty
   * over a real repository.
   */
  readonly keeperCalls: Array<KeeperCall>
  /**
   * Over a real repository, every git command the real keeper and the
   * status ref listing ran, in order, apart from `gitCalls`; the same
   * injections apply.
   */
  readonly refGitCalls: Array<GitInvocation>
  /**
   * Every call the made-up worktree's scripted restorer received, in order;
   * empty over a real repository.
   */
  readonly restorerCalls: ReadonlyArray<RestorerCall>
  /** What the scripted restorer answers; a test sets it before the command. */
  readonly restorerScript: RestorerScript
  /** What the made-up worktree's snapshot answers (dogfood-22). */
  readonly snapshotScript: SnapshotScript
  /** The base of every snapshot the made-up worktree took, in order. */
  readonly snapshotCalls: Array<Revision>
  /**
   * Every root the review's walk was asked to list, in order (dogfood-9),
   * whichever walk answered.
   */
  readonly walkedRoots: () => ReadonlyArray<string>
  /**
   * The fake walk capability (dogfood-9 owner ruling 8): what answers the
   * review's walk. By default the real walk over the harness's directory,
   * where the fake client writes its rollouts under the launch's
   * `CODEX_HOME`; a test sets `walk` before the command to answer
   * otherwise, a failure included.
   */
  readonly walkScript: WalkScript
  /** The ledger without tracing or injection, for the tests' own reads. */
  readonly rawLedger: LedgerStore
  /**
   * What `status` runs over: the same capabilities, with the stores opened
   * read-only.
   */
  readonly status: StatusContext
}

export interface HarnessOptions {
  readonly script: ClientScript
  /** Seed readings with room and a monotonic clock, so pacing allows Claude. */
  readonly allowing: boolean
  readonly worktreePasses: boolean
  readonly installed: string
  /**
   * Record a real supervisor worktree of a disposable repository instead of a
   * made-up one.
   */
  readonly repository: boolean
  /**
   * The configuration's clients, which `session open` resolves its flags
   * over (dogfood-24): by default `{ "reviewer": "codex" }`, Codex on
   * every round, as before the default schedule.
   */
  readonly clients: SourcedPolicy
}

export const defaults: HarnessOptions = {
  script: claudeSuccess,
  allowing: true,
  worktreePasses: true,
  installed: pins[Clients.Claude],
  repository: false,
  clients: plainCodexClients,
}

/** Close's HEAD read over `context`'s handoff git, as close reads it. */
const sessionHeadOf = (context: SessionContext): ReadSessionHead => {
  const read: ReadSessionHead = (identity) =>
    context.capabilities.handoffGit(identity).readHead()
  return read
}

/**
 * A status context over `context`'s reads, with the ledger read by `ledgerRead`
 * and refs listed by `listKeptRefs`; close's HEAD read is `context`'s own
 * (dogfood-28 ruling 4).
 */
export const statusOver = (
  context: SessionContext,
  ledgerRead: Effect.Effect<LedgerSnapshot, LedgerError | LedgerBusy>,
  listKeptRefs: ListKeptRefs,
): StatusContext => ({
  capabilities: {
    log: context.capabilities.log,
    ledgerRows: Effect.map(ledgerRead, Option.some),
    readProcesses: context.capabilities.readProcesses,
    readClientVersion: context.capabilities.readClientVersion,
    checkWorktree: context.capabilities.checkWorktree,
    nowMono: context.capabilities.nowMono,
    stateFiles: context.capabilities.stateFiles,
    regularFilePresent,
    stateDirectory: {
      files: accountStateFiles,
      stateDir: context.settings.stateDir,
    },
    listKeptRefs,
    readSessionHead: Option.some(sessionHeadOf(context)),
  },
  settings: context.settings,
})
