// Every typed failure a launch attempt may stop with, in groups, and for each
// whether it is a deliberate refusal (every armed waiver expires) or a failure
// to read, write or run (none expires); the groups make `isRefusal`'s table.
// A rules refusal for `Drift` or a departure refusal keeps the waivers.
import type { WritablePathsNeedClaude } from "../domain/codex-editing-profile.ts"
import { Array as Arr, type Cause } from "effect"
import { constant } from "effect/Function"
import { keepsArmedWaiver } from "../features/command-refusals-gate.ts"
import type {
  AttributeSourcesRefused,
  AttributeSourcesUnread,
} from "../domain/attributes.ts"
import type {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../domain/codex-home.ts"
import type { CodexPinUnverified } from "../domain/profiles.ts"
import { type PositionMoved, type ProjectLogError } from "../domain/events.ts"
import type {
  ExcludeUnreadable,
  KeptRefFailed,
  KeptRefNameRefused,
} from "../domain/kept-ref-errors.ts"
import type { GrantSettled, LedgerBusy, LedgerError } from "../domain/ledger.ts"
import type { ClientStartFailed } from "../domain/process.ts"
import type {
  SnapshotIndexFailed,
  SnapshotObjectFormatRefused,
  SnapshotRefused,
  SnapshotStepFailed,
} from "../domain/snapshot.ts"
import type { SnapshotPreflightRefused } from "../domain/snapshot-preflight.ts"
import type {
  GitCommandFailed,
  GitOutputUndecodable,
  PathUnreadable,
} from "../domain/worktree-errors.ts"
import type {
  NodeUnusable,
  TestLaunchFilesFailed,
  TestLaunchPathRefused,
  TestProgramMissing,
  WritablePathRefused,
} from "../domain/test-commands.ts"
import type {
  CheckCommandRefused,
  ProfilePathUnsafe,
} from "../format/claude-settings.ts"
import type { TestCommandRefused } from "../format/claude-test-settings.ts"
import type { RawOutputFailed } from "../runtime/client-launch.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type {
  BriefTooLarge,
  ChangedPathsUnread,
  ChangePatchChanged,
  ChangePatchUnreadable,
  CommandRefused,
  FileNotUtf8,
  FindingsFileUnreadable,
  LostRace,
  QuotaHeld,
  RecordedFileChanged,
  StartTreeUnlisted,
  TaskFileChanged,
  WaiverRefused,
} from "./session-errors.ts"

/**
 * The failures of the command's rules and consents: the rules, quota, a
 * refused `--waive`, a lost race at batch I, and for a review a Codex pin,
 * home or login that fails its judgment.
 */
export type RuleStop =
  | CodexHomeRefused
  | CodexLoginMissing
  | CodexPinUnverified
  | CommandRefused
  | LostRace
  | QuotaHeld
  | WaiverRefused

/**
 * The failures of the files a launch reads: a recorded file that changed, a
 * file that is not UTF-8, a findings file that is missing or undecodable,
 * a change's patch that changed or cannot be read (dogfood-25 owner ruling
 * 14), a brief too large for one argument, and state or paths unread.
 */
export type FileStop =
  | BriefTooLarge
  | ChangedPathsUnread
  | ChangePatchChanged
  | ChangePatchUnreadable
  | FileNotUtf8
  | FindingsFileUnreadable
  | PathUnreadable
  | RecordedFileChanged
  | StartTreeUnlisted
  | StateFileFailed
  | TaskFileChanged

/**
 * The failures of git and of the kept refs: attribute sources, the
 * snapshot, and the keeping of a tree by ref (dogfood-8).
 */
export type GitStop =
  | AttributeSourcesRefused
  | AttributeSourcesUnread
  | ExcludeUnreadable
  | GitCommandFailed
  | GitOutputUndecodable
  | KeptRefFailed
  | KeptRefNameRefused
  | SnapshotIndexFailed
  | SnapshotObjectFormatRefused
  | SnapshotPreflightRefused
  | SnapshotRefused
  | SnapshotStepFailed

/**
 * The failures of the stores and the processes: the ledger, the log, the
 * client and its raw output; `NoSuchElementError` arises only when state the
 * rules required is missing, a fault and not a decision.
 */
export type StoreStop =
  | Cause.NoSuchElementError
  | ClientStartFailed
  | GrantSettled
  | LedgerBusy
  | LedgerError
  | PositionMoved
  | ProjectLogError
  | RawOutputFailed

/**
 * The failures of a launch's profile and of a launch with test commands
 * (dogfood-11 ruling 9): an unsafe profile path, a check or test command
 * the profile refuses, a program, Node or path refused before admission, and
 * the launch files it could not make after.
 */
export type TestLaunchStop =
  | CheckCommandRefused
  | NodeUnusable
  | ProfilePathUnsafe
  | TestCommandRefused
  | TestLaunchFilesFailed
  | TestLaunchPathRefused
  | TestProgramMissing
  | WritablePathRefused
  | WritablePathsNeedClaude

/**
 * Every typed failure a launch attempt (`implement`, `review`, `correct`) may
 * stop with under the lock.
 */
export type AttemptStop =
  RuleStop | FileStop | GitStop | StoreStop | TestLaunchStop

// `refusal` and `failure` stay above the decision tables, which call them
// as the module loads.
/** A deliberate refusal: every armed waiver expires. */
const refusal = constant(true)

/**
 * A rules refusal expires every armed waiver unless one of its reasons
 * keeps it (`keepsArmedWaiver`): `Drift`, or one of `review`'s three
 * departure refusals, `DepartureNeedsReason`, `NoDeparture` and
 * `NoReviewedTree` (dogfood-23 owner ruling 21).
 */
const unlessDrift = (refused: CommandRefused): boolean =>
  !Arr.some(refused.reasons, keepsArmedWaiver)

/**
 * Each {@link RuleStop} is a refusal, but a `CommandRefused` holding `Drift`
 * or a departure refusal (`unlessDrift`).
 */
export const ruleDecisions = {
  CodexHomeRefused: refusal,
  CodexLoginMissing: refusal,
  CodexPinUnverified: refusal,
  /**
   * A refusal unless one of its reasons is `Drift` (design section 3) or a
   * departure refusal (dogfood-23 owner ruling 21).
   */
  CommandRefused: unlessDrift,
  LostRace: refusal,
  QuotaHeld: refusal,
  WaiverRefused: refusal,
}

/** A failure to read, write or run: no waiver expires. */
const failure = constant(false)

/**
 * The missing or changed files are refusals; an unread one is a failure,
 * but a change's patch, missing or unread, is a refusal, as the findings
 * file is (dogfood-25 owner ruling 14), as is a brief too large (F1).
 */
export const fileDecisions = {
  BriefTooLarge: refusal,
  ChangedPathsUnread: failure,
  ChangePatchChanged: refusal,
  ChangePatchUnreadable: refusal,
  FileNotUtf8: refusal,
  FindingsFileUnreadable: refusal,
  PathUnreadable: failure,
  RecordedFileChanged: refusal,
  StartTreeUnlisted: failure,
  StateFileFailed: failure,
  TaskFileChanged: refusal,
}

/**
 * Refused attribute sources and the snapshot's refusals, and a kept ref's
 * name refused for an unsafe id, are refusals; a git or ref command that did
 * not do its work is a failure.
 */
export const gitDecisions = {
  AttributeSourcesRefused: refusal,
  AttributeSourcesUnread: failure,
  ExcludeUnreadable: failure,
  GitCommandFailed: failure,
  GitOutputUndecodable: failure,
  KeptRefFailed: failure,
  KeptRefNameRefused: refusal,
  SnapshotIndexFailed: failure,
  SnapshotObjectFormatRefused: refusal,
  SnapshotPreflightRefused: refusal,
  SnapshotRefused: refusal,
  SnapshotStepFailed: failure,
}

/** Each is a failure; the client's two follow batch I (waiver-expiry.ts). */
export const storeDecisions = {
  ClientStartFailed: failure,
  GrantSettled: failure,
  LedgerBusy: failure,
  LedgerError: failure,
  NoSuchElementError: failure,
  PositionMoved: failure,
  ProjectLogError: failure,
  RawOutputFailed: failure,
}

/** Each is a refusal but the launch files made after admission. */
export const testLaunchDecisions = {
  CheckCommandRefused: refusal,
  NodeUnusable: refusal,
  ProfilePathUnsafe: refusal,
  TestCommandRefused: refusal,
  TestLaunchFilesFailed: failure,
  TestLaunchPathRefused: refusal,
  TestProgramMissing: refusal,
  WritablePathRefused: refusal,
  WritablePathsNeedClaude: refusal,
}
