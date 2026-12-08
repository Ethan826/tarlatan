// The "Progress" sections dogfood-26 adds to the implement and correct
// briefs (its ruling 10), written out here, so a change of the text in
// Format fails the tests that use them; and the same sections as the
// lines `insertedBefore` takes, each ending with the blank line after it.
import { Array as Arr, String as Str } from "effect"

/** The implementer's section: the checklist from Steps and Tests. */
export const implementProgressSection =
  "## Progress\n\n" +
  "Post a checklist as your first message: one line per item of the\n" +
  "task's Steps and of its Tests table, in their order, each in the form\n" +
  "`- [ ] <n>. <item>`, numbered from 1. At each milestone, post the\n" +
  "whole checklist again with every finished item ticked, as\n" +
  "`- [x] <n>. <item>`, so the owner can follow your progress."

/** The corrector's section: the checklist from the findings. */
export const correctProgressSection =
  "## Progress\n\n" +
  "Post a checklist as your first message: one line per finding to\n" +
  "address, in their order, each in the form `- [ ] <n>. <finding>`,\n" +
  "numbered from 1. At each milestone, post the whole checklist again\n" +
  "with every finished item ticked, as `- [x] <n>. <finding>`, so the\n" +
  "owner can follow your progress."

/** `section` as lines, with the blank line that follows it. */
const linesOf = (section: string): ReadonlyArray<string> =>
  Arr.append(Str.split(section, "\n"), "")

/** The implementer's section as lines. */
export const implementProgressLines = linesOf(implementProgressSection)

/** The corrector's section as lines. */
export const correctProgressLines = linesOf(correctProgressSection)
