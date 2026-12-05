// The line a launch writes on stderr once its intent is in the log
// (dogfood-19 owner ruling 3; coordinator plumbing design, section 1):
// `{"_tag":"Launching","opId":"<opId>"}`, one compact JSON object, so a
// coordinator that backgrounded the launch learns the operation to wait on.
import { Formatter } from "effect"
import type { OpId } from "../domain/ids.ts"

/** The tag of the announcement's JSON object. */
const launchingTag = "Launching"

/**
 * The announcement of the operation `opId` as one line of compact JSON,
 * `_tag` first, then `opId`.
 */
export const launchingLine = (opId: OpId): string =>
  Formatter.formatJson({ _tag: launchingTag, opId })
