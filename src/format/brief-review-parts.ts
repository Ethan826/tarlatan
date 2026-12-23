// Two bodies of the review brief (brief.ts): "Changed paths" and "Handoff
// from the previous step". Apart from brief.ts so it stays within its
// length; the words are as before.
import { Array, String } from "effect"
import { paragraphBreak, fileText } from "./brief-layout.ts"
import { changeLines } from "./brief-since.ts"
import type { ChangedPath } from "./name-status.ts"
import { testClaimsUnverified } from "./test-brief.ts"

/** The line before a non-empty list of changed paths. */
const changesIntroduction = String.ReducerConcat.combineAll([
  "From `git diff-tree -r --name-status` between the base revision and the\n",
  "tree, each path as a JSON string:",
])

/** What the review brief says when the diff lists nothing. */
const noChanges = "No path changed between the base revision and the tree."

/**
 * The body of "Handoff from the previous step": the handoff, then, when
 * `testClaims` is true, a blank line and the sentence that every test
 * statement in it is an unverified claim (A13). Otherwise the handoff
 * alone, byte for byte.
 */
export const handoffBody = (
  handoff: string,
  testClaims: boolean | undefined,
) =>
  testClaims === true
    ? `${fileText(handoff)}${paragraphBreak}${testClaimsUnverified}`
    : fileText(handoff)

/** The changed paths, one per line, or the statement that there are none. */
export const changesText = (changes: ReadonlyArray<ChangedPath>) =>
  Array.isReadonlyArrayNonEmpty(changes)
    ? `${changesIntroduction}${paragraphBreak}${changeLines(changes)}`
    : noChanges
