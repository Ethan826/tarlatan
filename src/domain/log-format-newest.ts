// The format table's newest entries: the events that need format 4, 5 or
// 6, apart from log-format.ts so that module stays within its length
// (dogfood-55 ruling 12), as log-format-finished.ts is.
import {
  coordinatorFormat,
  findingLedgerFormat,
  type LogFormat,
  sessionRecordFormat,
} from "./log-formats.ts"

/** An event no release before v0.3.0 decodes: format 4. */
const formatFour = (): LogFormat => coordinatorFormat

/** An event no build before the shared session record decodes: format 5. */
const formatFive = (): LogFormat => sessionRecordFormat

/** An event no build before the finding ledger's overrule decodes: 6. */
const formatSix = (): LogFormat => findingLedgerFormat

/** The coordinator's events, which no release before v0.3.0 decodes (4). */
export const formatFourEvents = {
  /** A step's or task review's cost (dogfood-20 owner ruling 1). */
  StepCostRecorded: formatFour,
  /** The process that runs a launch (dogfood-21 owner ruling 3). */
  LauncherRecorded: formatFour,
}

/**
 * The shared session record's events and client selection's (5): no build
 * before them decodes any of them (dogfood-23 owner ruling 3).
 */
export const formatFiveEvents = {
  /** A logged hand edit (dogfood-22 owner ruling 1). */
  ChangeRecorded: formatFive,
  /** A check's intent (dogfood-26 ruling 2). */
  CheckIntended: formatFive,
  /** A check command's start (dogfood-26 ruling 2). */
  CheckCommandStarted: formatFive,
  /** A check command's result (dogfood-26 ruling 2). */
  CheckCommandRecorded: formatFive,
  /** A check's end (dogfood-26 ruling 2). */
  CheckEnded: formatFive,
  /** A check waived (dogfood-26 ruling 2). */
  CheckWaived: formatFive,
  /** A departure from the schedule (dogfood-23 owner ruling 3). */
  ClientChosen: formatFive,
  /** A review's scope (dogfood-23 owner ruling 3). */
  ReviewScoped: formatFive,
  /** A waived gate (dogfood-23 owner ruling 3). */
  GateWaived: formatFive,
  /** The policy a session records at open (dogfood-24 owner ruling 2). */
  PolicyRecorded: formatFive,
  /** The paths an editing attempt deleted (Codex editing, D3). */
  PathsDeleted: formatFive,
}

/**
 * The finding ledger's events (6): `FindingOverruledElsewhere`, which no
 * build before dogfood-55 decodes (ruling 4), and `FindingSettled`, which
 * none before dogfood-56 decodes, so a release that knows only 5 refuses a
 * log holding either as newer.
 */
export const formatSixEvents = {
  /** An overrule outside its review's correction (dogfood-55 ruling 4). */
  FindingOverruledElsewhere: formatSix,
  /** A logged change recorded as a finding's fix (dogfood-56 ruling 5). */
  FindingSettled: formatSix,
}
