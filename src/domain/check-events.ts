// The events of `tl check` (shared session record design, section 4;
// dogfood-26 rulings 2, 5 and 7): the intent with the setup and commands as
// configured, each command's holder as it starts, each entry's record, the
// check's end and the owner's waiver. A check is not an attempt: none of
// them enters the session line. Each needs log format 5, so a release that
// knows only formats 1 to 4 refuses the log as newer.
import { Schema } from "effect"
import { ChangeNote } from "./change-events.ts"
import {
  CheckArgv,
  CheckEnding,
  CheckOutcome,
  CheckSetup,
  ConfiguredCheck,
} from "./check-endings.ts"
import { OpId, Revision } from "./ids.ts"
import { EpochSeconds } from "./launcher.ts"
import { ProcessId } from "./process.ts"
import { SessionId, Sha256 } from "./session.ts"
import { pathText } from "./session-event-fields.ts"

/**
 * An entry's position in a check: 0 is setup when one is configured, and
 * the commands follow in the configuration's order.
 */
export const CheckIndex = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/** A duration in whole milliseconds, never negative. */
export const DurationMillis = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

const checkIntendedClass = Schema.TaggedClass<CheckIntended>()
/**
 * `tl check` in session `sessionId` is about to export the current tree
 * `tree` and run, as operation `opId` (dogfood-26 ruling 2): the setup, if
 * any, and the commands as the configuration gave them, and whether
 * `--again` was given. Appended with `LauncherRecorded` in one batch.
 */
export class CheckIntended extends checkIntendedClass("CheckIntended", {
  sessionId: SessionId,
  opId: OpId,
  tree: Revision,
  setup: Schema.OptionFromOptionalKey(CheckSetup),
  commands: Schema.NonEmptyArray(ConfiguredCheck),
  again: Schema.Boolean,
}) {}

const checkCommandStartedClass = Schema.TaggedClass<CheckCommandStarted>()
/**
 * Entry `index` of check `opId` is running under the holder `holderPid`,
 * which leads its own process group, started at `holderStart` in UTC epoch
 * seconds, absent when the one listing taken for it gave none (dogfood-26
 * ruling 5, owner confirmed). Appended once the holder spawned, before the
 * run is waited on, so a check whose `tl` died is still seen running while
 * that group lives.
 */
export class CheckCommandStarted extends checkCommandStartedClass(
  "CheckCommandStarted",
  {
    opId: OpId,
    index: CheckIndex,
    holderPid: ProcessId,
    holderStart: Schema.OptionFromOptionalKey(EpochSeconds),
  },
) {}

const checkCommandRecordedClass = Schema.TaggedClass<CheckCommandRecorded>()
/**
 * Entry `index` of check `opId`, named `name` (`setup` for the setup
 * entry), ran `argv` and ended with `ending` after `durationMs`
 * milliseconds, monotonic, from its start to the report of its end; 0 for
 * an entry that did not start or was skipped. Only a started entry has an
 * output file, published as a state file byte for byte, with its SHA-256.
 */
export class CheckCommandRecorded extends checkCommandRecordedClass(
  "CheckCommandRecorded",
  {
    opId: OpId,
    index: CheckIndex,
    name: Schema.String.check(Schema.isNonEmpty()),
    argv: CheckArgv,
    ending: CheckEnding,
    durationMs: DurationMillis,
    outputFile: Schema.OptionFromOptionalKey(pathText),
    outputDigest: Schema.OptionFromOptionalKey(Sha256),
  },
) {}

/** Check `opId` ended with `outcome` (dogfood-26 ruling 4). */
export class CheckEnded extends Schema.TaggedClass<CheckEnded>()("CheckEnded", {
  opId: OpId,
  outcome: CheckOutcome,
}) {}

/**
 * The owner waived the check of session `sessionId`'s current tree `tree`
 * as operation `opId`, for `note` (design section 4; dogfood-26 ruling 7):
 * one tree only. It satisfies the check gates of that tree (dogfood-27).
 */
export class CheckWaived extends Schema.TaggedClass<CheckWaived>()(
  "CheckWaived",
  {
    sessionId: SessionId,
    opId: OpId,
    tree: Revision,
    note: ChangeNote,
  },
) {}
