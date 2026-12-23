// `tl account --to <rev>`'s comparison as Markdown (dogfood-40b2 ruling
// 4): the commit's full id, then each path it changed that the session did
// not, or to another state, as "landed, not in the session" with both
// states; or that no path did; or why the comparison was not made. Paths
// are code spans, as everywhere in the account.
import { Array as Arr, Match, Option, String } from "effect"
import type {
  Landing,
  LandedPath,
  LandedState,
} from "../domain/account-landing.ts"
import type { Account } from "../domain/account.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { markdownPath } from "./account-markdown-path.ts"

/** What a path the commit changed outside the session reads (ruling 4). */
export const landedOutside = "landed, not in the session"

/** What a landing not compared reads (ruling 4). */
export const notCompared = "landing not compared"

/** The landing section's lines; none without `--to`. */
export const landingLines = (account: Account): ReadonlyArray<string> =>
  Option.match(account.landing, {
    onNone: () => Arr.empty(),
    onSome: (landing) => [
      String.empty,
      "## Landing",
      String.empty,
      ...landedLines(landing),
    ],
  })

/** The comparison's lines, or why it was not made. */
const landedLines = (landing: Landing): ReadonlyArray<string> =>
  Match.valueTags(landing, {
    LandingCompared: (compared) => [
      `- Commit: ${compared.revision}`,
      ...pathLines(compared.paths),
    ],
    LandingNotCompared: (skipped) => [
      `- Commit: ${skipped.revision}`,
      `- ${notCompared}: ${reversiblyPrintable(skipped.detail)}`,
    ],
  })

/** Each path landed outside the session, or that none did. */
const pathLines = (paths: ReadonlyArray<LandedPath>): ReadonlyArray<string> =>
  Arr.isReadonlyArrayEmpty(paths)
    ? ["- no path landed outside the session"]
    : Arr.map(paths, landedLine)

/** One path landed outside the session, with both states. */
const landedLine = (landed: LandedPath): string =>
  String.ReducerConcat.combineAll([
    `- ${markdownPath(landed.path)}: ${landedOutside}; the commit left `,
    `${stateText(landed.landed)}, the session ${sessionText(landed)}`,
  ])

/** The session's state of the path, or that it did not change it. */
const sessionText = (landed: LandedPath): string =>
  Option.match(landed.session, {
    onNone: () => "did not change it",
    onSome: (state) => `left ${stateText(state)}`,
  })

/** A state: its mode and object id. */
const stateText = (state: LandedState): string => `${state.mode} ${state.id}`
