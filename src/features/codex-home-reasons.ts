// The reasons a Codex home or one of its directories is refused, as text:
// a pure mapping from a reading to reasons, apart from the judgments that
// combine them.
import { Array as Arr, Match, Schema, String as Str } from "effect"
import {
  CodexEntryFound,
  type CodexEntryReading,
  type CodexEntryUninspected,
  type CodexHomeReading,
} from "../domain/codex-home.ts"
import { HomeAbsent } from "../domain/git-home.ts"
import { privateHomeMode } from "./git-home.ts"

/** The radix of a mode as the owner reads it. */
export const octal = 8

/**
 * The reasons the home's entries refuse it: each forbidden entry found,
 * then each whose presence could not be ruled out, naming the failure
 * (finding D9-REVIEW-8).
 */
export const entryReasons = (
  reading: CodexHomeReading,
): ReadonlyArray<string> =>
  Arr.appendAll(
    Arr.map(reading.planted, plantedReason),
    Arr.map(reading.uninspected, uninspectedReason),
  )

/**
 * The reasons a directory that may still be created cannot be used: none when
 * it is absent.
 */
export const presentReasons = (
  reading: CodexEntryReading,
): ReadonlyArray<string> =>
  Schema.is(HomeAbsent)(reading) ? Arr.empty() : directoryReasons(reading)

/** Every reason one directory reading cannot be used. */
export const directoryReasons = (
  reading: CodexEntryReading,
): ReadonlyArray<string> =>
  Match.valueTags(reading, {
    HomeAbsent: () => ["is missing"],
    HomeUnreadable: (failed) => [`is unreadable: ${failed.reason}`],
    CodexEntryUnchecked: () => [
      "was not inspected, since the directory above it is not a real one",
    ],
    CodexEntryFound: foundReasons,
  })

/** The reason a forbidden entry refuses the home. */
const plantedReason = (relative: string): string =>
  `holds ${relative}, which the reviewer would load`

/**
 * The reason a forbidden entry that could not be inspected refuses the home.
 */
const uninspectedReason = (uninspected: CodexEntryUninspected): string =>
  Str.ReducerConcat.combineAll([
    `could not inspect ${uninspected.entry}, `,
    `which the reviewer would load if present: ${uninspected.reason}`,
  ])

/** The reasons a found directory cannot be used; its entries are allowed. */
const foundReasons = (found: CodexEntryFound): ReadonlyArray<string> =>
  Arr.flatten([
    found.link ? ["is a symbolic link"] : Arr.empty<string>(),
    !found.link && !found.directory
      ? ["is not a directory"]
      : Arr.empty<string>(),
    found.ownerUid === found.userUid
      ? Arr.empty<string>()
      : [`is owned by uid ${String(found.ownerUid)}, not tarlatan's`],
    found.mode === privateHomeMode
      ? Arr.empty<string>()
      : [`has mode ${found.mode.toString(octal)}, not 700`],
  ])
