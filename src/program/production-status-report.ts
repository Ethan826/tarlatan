// The values `status` shows in production: how git's HOME, the Codex home
// and login, a missing state and the store versions read. They stand apart
// from the reads that build them, which only this module's readers need.
import { Result, Schema } from "effect"
import { CodexHomeRefused, CodexLoginMissing } from "../domain/codex-home.ts"
import { GitHomeRefused } from "../domain/git-home.ts"
import { TarlatanIdentity } from "../domain/tarlatan-identity.ts"
import type { CodexHomeJudged, CodexHomePaths } from "./codex-home.ts"
import { codexLoginCommand } from "./codex-home.ts"
import { StatusReport } from "./status-report.ts"
import { ReviewProfileStatus } from "./status-review.ts"
import {
  StatusFinding,
  TargetInForce,
  TargetReading,
} from "./status-target-kinds.ts"

/**
 * Git's HOME at `path` passes B02's checks, so the worktree check may run with
 * it.
 */
export class GitHomeUsable extends Schema.TaggedClass<GitHomeUsable>()(
  "GitHomeUsable",
  {
    path: Schema.String,
  },
) {}

/**
 * Git's HOME as status judged it, without making it (batch review B02):
 * usable, or `GitHomeRefused` with every reason, in which case the
 * worktree check was skipped.
 */
export const GitHomeReading = Schema.Union([GitHomeUsable, GitHomeRefused])
/** Git's HOME as status judged it; see {@link GitHomeReading}. */
export type GitHomeReading = typeof GitHomeReading.Type

/**
 * The reviewer's Codex home at `path` passes its checks (dogfood-9 owner ruling
 * 4).
 */
export class CodexHomeUsable extends Schema.TaggedClass<CodexHomeUsable>()(
  "CodexHomeUsable",
  {
    path: Schema.String,
  },
) {}

/**
 * The reviewer's Codex home as status judged it, without creating it
 * (dogfood-9 owner ruling 9): usable, or `CodexHomeRefused` with every
 * reason, a home not yet made included.
 */
export const CodexHomeStatus = Schema.Union([CodexHomeUsable, CodexHomeRefused])
/** The Codex home as status judged it; see {@link CodexHomeStatus}. */
export type CodexHomeStatus = typeof CodexHomeStatus.Type

/**
 * The reviewer's own login file is at `path` (dogfood-9 owner ruling 5); its
 * contents were not read.
 */
export class CodexLoginPresent extends Schema.TaggedClass<CodexLoginPresent>()(
  "CodexLoginPresent",
  {
    path: Schema.String,
  },
) {}

/**
 * The reviewer's login as status found it by `lstat` alone: present, or
 * `CodexLoginMissing` with the command that makes it.
 */
export const CodexLoginStatus = Schema.Union([
  CodexLoginPresent,
  CodexLoginMissing,
])
/** The reviewer's login as status found it; see {@link CodexLoginStatus}. */
export type CodexLoginStatus = typeof CodexLoginStatus.Type

/**
 * The state directory has no project log, so there is no state to show;
 * nothing was created. `findings` lists what status found wrong first.
 * The reviewer's checks need no log, so they are shown too (dogfood-9
 * owner rulings 1 and 9): the configured Codex pin beside the verified
 * version, the Codex home judged without creating it, and the login.
 */
export class StateMissing extends Schema.TaggedClass<StateMissing>()(
  "StateMissing",
  {
    stateDir: Schema.String,
    logPath: Schema.String,
    findings: Schema.Array(StatusFinding),
    reviewProfile: ReviewProfileStatus,
    codexHome: CodexHomeStatus,
    codexLogin: CodexLoginStatus,
  },
) {}

/**
 * Each store's format version as status read it from the header, never
 * stamped (owner ruling P5): `log` always, and `ledger` when a target is
 * in force and its ledger file is there. 0 means a store v0.1.0 wrote that
 * no writer has opened since; a log at 1 has not yet been raised to 2,
 * and is reported as 1 with no finding. A ledger status refused for
 * its version shows the version found. Printed as `{"log": 1, "ledger": 0}`,
 * or `{"log": 1}` with no ledger.
 */
export const StoreVersions = Schema.Struct({
  log: Schema.Int,
  ledger: Schema.OptionFromOptionalKey(Schema.Int),
})
/** Each store's format version as status read it; see {@link StoreVersions}. */
export type StoreVersions = typeof StoreVersions.Type
/** The outcome of `status`; see {@link StatusOutcome}. */
export type StatusOutcome = typeof StatusOutcome.Type

const productionStatusReportClass = Schema.TaggedClass<ProductionStatusReport>()

/**
 * What `status` shows in production: the findings, the binding against
 * the configuration, the target it ran on, git's HOME, the reviewer's
 * Codex home and login (dogfood-9), the status report
 * (re-review R03), the check commands the decoded configuration names,
 * in its order (dogfood-3b), and each store's format version (dogfood-5).
 */
export class ProductionStatusReport extends productionStatusReportClass(
  "ProductionStatusReport",
  {
    findings: Schema.Array(StatusFinding),
    target: TargetReading,
    inForce: TargetInForce,
    gitHome: GitHomeReading,
    codexHome: CodexHomeStatus,
    codexLogin: CodexLoginStatus,
    report: StatusReport,
    checkCommands: Schema.Array(Schema.String),
    storeVersions: StoreVersions,
    tarlatan: TarlatanIdentity,
  },
) {}

const missingClass = StateMissing.extend<StatusWithoutLog>("StatusWithoutLog")

/** The public status result when no project log exists. */
export class StatusWithoutLog extends missingClass({
  tarlatan: TarlatanIdentity,
}) {}

/** Adds the running identity to the facts available without a project log. */
export const missingWithIdentity = (
  missing: StateMissing,
  tarlatan: TarlatanIdentity,
) =>
  new StatusWithoutLog({
    stateDir: missing.stateDir,
    logPath: missing.logPath,
    findings: missing.findings,
    reviewProfile: missing.reviewProfile,
    codexHome: missing.codexHome,
    codexLogin: missing.codexLogin,
    tarlatan,
  })

/** What `status` prints, with the running identity even if state is missing. */
export const StatusOutcome = Schema.Union([
  StatusWithoutLog,
  ProductionStatusReport,
])

/**
 * The Codex home and the reviewer's login at `paths` as status shows
 * them, from the read-only judgment `judged`.
 */
export const codexHomeShown = (
  paths: CodexHomePaths,
  judged: CodexHomeJudged,
): {
  readonly codexHome: CodexHomeStatus
  readonly codexLogin: CodexLoginStatus
} => ({
  codexHome: Result.match(judged.home, {
    onSuccess: (): CodexHomeStatus => new CodexHomeUsable({ path: paths.root }),
    onFailure: (refused): CodexHomeStatus => refused,
  }),
  codexLogin: judged.loginPresent
    ? new CodexLoginPresent({ path: paths.login })
    : new CodexLoginMissing({
        path: paths.login,
        command: codexLoginCommand(paths),
      }),
})
