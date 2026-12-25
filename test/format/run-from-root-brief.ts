// The "Denials" text of Claude's implement and correct briefs before and
// after dogfood-52 (owner ruling 3), each written out by hand, and the one
// place a stored brief golden takes the new text at comparison time
// (dogfood-52 ruling 4): the new sentence after the first rewraps the
// paragraph, so the old paragraph is replaced whole, exactly once.
import { expect } from "@effect/vitest"

/** The "Denials" text before dogfood-52 (dogfood-18 owner ruling 6). */
export const denialsBeforeRunFromRoot =
  "Bash runs only the commands named above. Read and edit files inside\n" +
  "the working directory with the Read, Edit and Write tools: when Bash\n" +
  "refuses such a read or edit, use those tools instead. When the effect\n" +
  "itself is refused (a path outside the working directory, a protected\n" +
  "path, the purpose of a refused command such as `git commit`), quote\n" +
  "the denial in your handoff and stop. A warning that a tool could not\n" +
  "write a temporary or cache file, when the command still ran and\n" +
  "printed its result, is not a denial: note it and continue. Do not\n" +
  "delete files: list each file to delete in your handoff, and the\n" +
  "coordinator deletes it."

/** The "Denials" text of dogfood-52 owner ruling 3, with its line breaks. */
export const denialsRunFromRoot =
  "Bash runs only the commands named above. Run each one from the working\n" +
  "directory itself, never from a directory inside it: the shell leaves a\n" +
  "scratch directory where it stands, and a check can fail on it. Read\n" +
  "and edit files inside the working directory with the Read, Edit and\n" +
  "Write tools: when Bash refuses such a read or edit, use those tools\n" +
  "instead. When the effect itself is refused (a path outside the working\n" +
  "directory, a protected path, the purpose of a refused command such as\n" +
  "`git commit`), quote the denial in your handoff and stop. A warning\n" +
  "that a tool could not write a temporary or cache file, when the\n" +
  "command still ran and printed its result, is not a denial: note it and\n" +
  "continue. Do not delete files: list each file to delete in your\n" +
  "handoff, and the coordinator deletes it."

/** The sentence ruling 3 adds, its line breaks read as spaces. */
const runFromRootSentence =
  "Run each one from the working directory itself, never from a " +
  "directory inside it: the shell leaves a scratch directory where it " +
  "stands, and a check can fail on it."

/** `text` with each line break read as a space. */
const unwrapped = (text: string) => text.replaceAll("\n", " ")

/**
 * A Claude editing brief golden `text` with its old "Denials" text, which
 * it holds exactly once, replaced by ruling 3's; the result holds the new
 * sentence exactly once.
 */
export const withRunFromRoot = (text: string) => {
  const parts = text.split(denialsBeforeRunFromRoot)
  expect(parts).toHaveLength(2)
  const ruled = parts.join(denialsRunFromRoot)
  expect(unwrapped(ruled).split(runFromRootSentence)).toHaveLength(2)
  return ruled
}
