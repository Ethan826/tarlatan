// Final messages of reviews that stopped early (dogfood-26 ruling 11): the
// marker `Review incomplete: <reason>` right before an empty findings
// block and before a valid non-empty one, and the same line inside a
// fenced block, where it is not a marker, and in a `>` quote, where it is
// one since 0.3.19.

/** The reason every marker here gives. */
export const incompleteReason = "the profile denied reading node_modules"

/** The marker line. */
const marker = `Review incomplete: ${incompleteReason}`

/** A stopped review with an empty findings block. */
export const incompleteEmptyBlock =
  "I read four files before a read was denied.\n\n" +
  `${marker}\n` +
  "```json\n[]\n```\n"

/** A stopped review with a valid block holding one finding. */
export const incompleteWithFindings =
  "One problem so far.\n\n" +
  `${marker}\n` +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}]\n' +
  "```\n"

/** The marker inside a fenced block, then a clean empty block. */
export const markerInFence =
  "The brief asks for this line when a review stops:\n\n" +
  "```text\n" +
  `${marker}\n` +
  "```\n\n" +
  "The change does what the task asks.\n\n```json\n[]\n```\n"

/** The marker quoted, then a clean empty block. */
export const markerQuoted =
  "The brief says a stopped review writes:\n\n" +
  `> ${marker}\n\n` +
  "The change does what the task asks.\n\n```json\n[]\n```\n"
