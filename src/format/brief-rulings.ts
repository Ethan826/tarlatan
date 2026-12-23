// The "Owner rulings" section every brief carries right after the task, apart
// from brief.ts because it has its own wording and mark rules.
import { Array, Option, String } from "effect"
import type { Ruling } from "../domain/rulings.ts"
import { paragraphBreak, section } from "./brief-layout.ts"

/** What the rulings section says when the session has no ruling. */
const noRulings = "None."

/**
 * What the review brief's rulings section adds after the rulings, on
 * one unwrapped line, exactly as owner ruling 7 (dogfood-6b) words it
 * (v0.2.0 design, "Briefs").
 */
export const rulingsSettle = String.ReducerConcat.combineAll([
  "A ruling settles its point. A finding that contradicts a ruling must ",
  "cite the ruling's id ",
  "and say why the ruling does not cover the case, or be left out.",
])

/** The "Owner rulings" section, placed right after the task in every brief. */
export const rulingsSection = (rulings: ReadonlyArray<Ruling>) =>
  section("Owner rulings", rulingsText(rulings))

/**
 * The body of "Owner rulings" (v0.2.0 design, "Briefs"): every ruling of
 * the session in order, its text as recorded, entries separated by a
 * blank line; `None.` when there is none. A scoped review's section lists
 * the rulings on the last findings the same way (brief-since.ts).
 */
export const rulingsText = (rulings: ReadonlyArray<Ruling>) =>
  Array.isReadonlyArrayNonEmpty(rulings)
    ? Array.join(Array.map(rulings, rulingEntry), paragraphBreak)
    : noRulings

/**
 * The marks after a ruling's id: `(supersedes Rn)` when it supersedes
 * one, then `(superseded by Rm)` when a later one superseded it.
 */
const rulingMarks = (ruling: Ruling) =>
  String.ReducerConcat.combineAll(
    Array.appendAll(
      Option.toArray(
        Option.map(ruling.supersedes, (id) => ` (supersedes ${id})`),
      ),
      Option.toArray(
        Option.map(ruling.supersededBy, (id) => ` (superseded by ${id})`),
      ),
    ),
  )

/**
 * One ruling as the briefs list it: `R1: <text>`, with its marks after the id.
 */
const rulingEntry = (ruling: Ruling) =>
  `${ruling.id}${rulingMarks(ruling)}: ${ruling.text}`
