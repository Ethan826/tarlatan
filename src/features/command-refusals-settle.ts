// The refusals of `tl change --settles` (dogfood-56 ruling 7): one tagged
// reason each, apart from the session refusals they join in the Refusal
// union. The overrule refusals the command shares (`FindingsUnreadable`,
// `FindingNotListed`, `FindingOverruledAlready`) stay with the rulings'.
import { Schema } from "effect"
import { OpId, Revision } from "../domain/ids.ts"

const findingNamesNoFileClass = Schema.TaggedClass<FindingNamesNoFile>()
/**
 * Finding `findingId` of review `reviewOpId` records no `file`, so no
 * change can settle it (ruling 3; owner decision A2); it can be answered
 * by a correction or overruled.
 */
export class FindingNamesNoFile extends findingNamesNoFileClass(
  "FindingNamesNoFile",
  { reviewOpId: OpId, findingId: Schema.String },
) {}

const findingListedTwiceClass = Schema.TaggedClass<FindingListedTwice>()
/**
 * The ledger lists finding id `findingId` of review `reviewOpId` more
 * than once, and the findings may differ in file and summary, so the id
 * does not say which one a change settles (ruling 7, task review F4). The
 * coordinator can still overrule it.
 */
export class FindingListedTwice extends findingListedTwiceClass(
  "FindingListedTwice",
  { reviewOpId: OpId, findingId: Schema.String },
) {}

const changeMissesFindingClass = Schema.TaggedClass<ChangeMissesFinding>()
/**
 * No path of the change is `path`, the path finding `findingId` of review
 * `reviewOpId` names, or under it when it is a directory (ruling 3; owner
 * decision A2), so the change cannot settle it.
 */
export class ChangeMissesFinding extends changeMissesFindingClass(
  "ChangeMissesFinding",
  { reviewOpId: OpId, findingId: Schema.String, path: Schema.String },
) {}

const changeRestoresRaisedClass = Schema.TaggedClass<ChangeRestoresRaised>()
/**
 * The change's `to`, `tree`, is the tree handed to review `reviewOpId`,
 * which raised finding `findingId` on it: the tree with the defect, which
 * no change settles (ruling 7, step 4).
 */
export class ChangeRestoresRaised extends changeRestoresRaisedClass(
  "ChangeRestoresRaised",
  { reviewOpId: OpId, findingId: Schema.String, tree: Revision },
) {}

/** The four refusals, as the Refusal union lists them. */
export const settleRefusalMembers = [
  FindingNamesNoFile,
  FindingListedTwice,
  ChangeMissesFinding,
  ChangeRestoresRaised,
] as const
