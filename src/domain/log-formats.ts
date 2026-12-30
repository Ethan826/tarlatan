// The project log's format numbers, one per release that first decoded an
// event; log-format.ts says which format each event needs and re-exports
// these. Apart so that module stays within its length.

/**
 * A log format an event can need: 1 (v0.1), 2 (v0.2), 3 (the task review,
 * dogfood-17), 4 (the coordinator's events, dogfood-20), 5 (the shared
 * session record, dogfood-22, and client selection's events, dogfood-23)
 * or 6 (the finding ledger's overrule, dogfood-55, and settlement,
 * dogfood-56).
 */
export type LogFormat =
  | typeof v01Format
  | typeof v02Format
  | typeof taskReviewFormat
  | typeof coordinatorFormat
  | typeof sessionRecordFormat
  | typeof findingLedgerFormat

/** The log format v0.1.1 decodes. */
export const v01Format = 1

/** The log format v0.2.x decodes and v0.1.1 does not. */
export const v02Format = 2

/**
 * The log format of the task review's events, which v0.2.x does not decode
 * (dogfood-17).
 */
export const taskReviewFormat = 3

/**
 * The log format of the coordinator's events (v0.3.0), which no earlier
 * release decodes: `StepCostRecorded` (dogfood-20 owner ruling 1) and
 * `LauncherRecorded` (dogfood-21 owner ruling 3).
 */
export const coordinatorFormat = 4

/**
 * The log format of the shared session record (v0.3.0, dogfood-22 owner
 * ruling 1), which no earlier build decodes: `ChangeRecorded`, a
 * `SnapshotKept` whose point is `KeptAtChange`, and since dogfood-23
 * `ClientChosen`, `ReviewScoped`, `GateWaived` and `PolicyRecorded`. An
 * open (`PolicyRecorded`) and a review (`ReviewScoped`) each raise a log
 * below 5 to 5 (dogfood-24 owner ruling 15). Since dogfood-25 a
 * `ReviewChecked` with `changes` needs it too (owner ruling 2).
 */
export const sessionRecordFormat = 5

/**
 * The log format of the finding ledger's events (v0.4.0, dogfood-55
 * ruling 4), which no earlier build decodes: `FindingOverruledElsewhere`,
 * an overrule of a finding outside its review's correction, and since
 * dogfood-56 `FindingSettled`, a logged change recorded as a finding's
 * fix. Only the first such overrule or settling change raises a log to 6,
 * in its own append; until then a log at 1 to 5 is read and written as
 * before.
 */
export const findingLedgerFormat = 6
