// Why `tl check` or `tl check waive` is refused (shared session record
// design, section 4; dogfood-26 rulings 3, 5 and 7): no checks configured,
// a check still running, a completed check or a waiver already on the
// current tree, or a process listing that could not be read. Apart from
// command-refusals.ts, which joins them to `Refusal`.
import { Schema } from "effect"
import { OpId } from "../domain/ids.ts"
import { ProcessId } from "../domain/process.ts"

const checksNotConfiguredClass = Schema.TaggedClass<ChecksNotConfigured>()
/**
 * The configuration has no `checks` block, so there is nothing to run or
 * waive (design section 4).
 */
export class ChecksNotConfigured extends checksNotConfiguredClass(
  "ChecksNotConfigured",
  {},
) {}

const checkStillRunningClass = Schema.TaggedClass<CheckStillRunning>()
/**
 * Check `opId` has no end and its launcher, or the process group its
 * last started holder `holderPid` led, is still listed (dogfood-26 ruling
 * 5); `holderPid` is absent before its first entry started.
 */
export class CheckStillRunning extends checkStillRunningClass(
  "CheckStillRunning",
  {
    opId: OpId,
    holderPid: Schema.OptionFromOptionalKey(ProcessId),
  },
) {}

const alreadyCheckedClass = Schema.TaggedClass<AlreadyChecked>()
/**
 * Check `opId` completed (`Passed` or `Failed`) on the current tree; a
 * check runs again only with `--again`, and a waiver never follows it
 * (dogfood-26 rulings 3 and 7).
 */
export class AlreadyChecked extends alreadyCheckedClass("AlreadyChecked", {
  opId: OpId,
}) {}

const alreadyWaivedClass = Schema.TaggedClass<AlreadyWaived>()
/** Waiver `opId` already stands on the current tree (dogfood-26 ruling 7). */
export class AlreadyWaived extends alreadyWaivedClass("AlreadyWaived", {
  opId: OpId,
}) {}

const processListingUnreadableClass =
  Schema.TaggedClass<ProcessListingUnreadable>()
/**
 * The UTC process listing a check with no end is judged by could not be
 * read or decoded, for `reason`, so whether it runs is unknown and never
 * guessed (dogfood-26 ruling 5).
 */
export class ProcessListingUnreadable extends processListingUnreadableClass(
  "ProcessListingUnreadable",
  { reason: Schema.String },
) {}

/** The check refusals, in the order the union lists them. */
export const checkRefusalMembers = [
  ChecksNotConfigured,
  CheckStillRunning,
  AlreadyChecked,
  AlreadyWaived,
  ProcessListingUnreadable,
] as const
