// Whether the reviewer's home, its login and the configured Codex pin
// allow a review (dogfood-9 owner rulings 1, 4 and 5). Git's home
// judgment refuses any non-empty directory, so the Codex home has its
// own: each of `codex-home`, `home/` and `codex/` is a real directory,
// not a link, owned by tarlatan's user, with mode exactly 0700 (the
// set-user-id, set-group-id and sticky bits included, finding F4), and
// the home holds none of the entries Domain forbids. Codex's own files
// are allowed. Program judges what exists before it creates anything
// (finding F5), creates only the missing subdirectories this judgment
// names, and then asks again; nothing that exists is cleared or moved.
import { Array as Arr, Match, Option, Result, Schema } from "effect"
import {
  codexConfigHomeName,
  CodexEntryFound,
  type CodexEntryReading,
  type CodexEntryUninspected,
  type CodexHomeReading,
  CodexHomeRefused,
  codexUserHomeName,
} from "../domain/codex-home.ts"
import { HomeAbsent } from "../domain/git-home.ts"
import {
  CodexPinUnverified,
  verifiedReviewProfile,
} from "../domain/profiles.ts"
import { privateHomeMode } from "./git-home.ts"

/** The radix of a mode as the owner reads it. */
const octal = 8

/** The hard-link count of a file that no other path names. */
const soleLink = 1

/** How each directory of the Codex home is named in a reason. */
const rootLabel = "codex-home"

/** How `home/` is named in a reason. */
const homeLabel = `${codexUserHomeName}/`

/** How `codex/` is named in a reason. */
const codexLabel = `${codexConfigHomeName}/`

/**
 * Why Program could not create each directory of the Codex home it tried
 * to create (finding D9-REVIEW-19): the failure's message, or none when
 * it did not try or the creation succeeded. A judgment adds a
 * directory's failure to its reasons only when the reading after the
 * attempt still refuses that directory, so a refusal for a missing or
 * unusable directory says what prevented provisioning it.
 */
export interface CodexHomeCreation {
  readonly root: Option.Option<string>
  readonly home: Option.Option<string>
  readonly codex: Option.Option<string>
}

/** No directory of the Codex home failed to be created: status's judgment, which creates nothing. */
export const nothingCreated: CodexHomeCreation = {
  root: Option.none(),
  home: Option.none(),
  codex: Option.none(),
}

/**
 * Passes a reading whose three directories are private, real and owned
 * by tarlatan's user and which holds no forbidden entry; otherwise fails
 * with {@link CodexHomeRefused} naming every reason, the directories'
 * first, in the order `codex-home`, `home/`, `codex/`, each refused
 * directory's creation failure in `creation` after its other reasons. An
 * absent directory is refused too: Program judges this way only after
 * creating what was missing, and status with {@link nothingCreated}.
 */
export const judgeCodexHome = (
  path: string,
  reading: CodexHomeReading,
  creation: CodexHomeCreation,
): Result.Result<void, CodexHomeRefused> =>
  refusedFor(
    path,
    Arr.flatten([
      labeled(
        rootLabel,
        withCreation(directoryReasons(reading.root), creation.root),
      ),
      labeled(
        homeLabel,
        withCreation(directoryReasons(reading.home), creation.home),
      ),
      labeled(
        codexLabel,
        withCreation(directoryReasons(reading.codex), creation.codex),
      ),
      entryReasons(reading),
    ]),
  )

/**
 * {@link judgeCodexHome} before Program creates a missing `home/` or
 * `codex/` (finding F5): an absent subdirectory is not a reason, every
 * other reason is, so a home that the full judgment would refuse for
 * what already exists is refused before anything is created in it.
 * `rootCreation` is why `codex-home` itself could not be created, added
 * when it is refused (finding D9-REVIEW-19).
 */
export const judgeCodexHomeBeforeCreation = (
  path: string,
  reading: CodexHomeReading,
  rootCreation: Option.Option<string>,
): Result.Result<void, CodexHomeRefused> =>
  refusedFor(
    path,
    Arr.flatten([
      labeled(
        rootLabel,
        withCreation(directoryReasons(reading.root), rootCreation),
      ),
      labeled(homeLabel, presentReasons(reading.home)),
      labeled(codexLabel, presentReasons(reading.codex)),
      entryReasons(reading),
    ]),
  )

/**
 * {@link judgeCodexHomeBeforeCreation} for a task review's login check,
 * which creates nothing (dogfood-17 correction 4, finding F4): a missing
 * `codex-home` passes, so the review goes on to refuse the missing login
 * with the command that makes it; a `codex-home` that is there is judged
 * for what already exists, so a link, a foreign owner, a wider mode or a
 * forbidden entry is refused as `review` refuses it, before any login
 * command is offered for a location that would be refused.
 */
export const judgeCodexHomeBeforeLogin = (
  path: string,
  reading: CodexHomeReading,
): Result.Result<void, CodexHomeRefused> =>
  Schema.is(HomeAbsent)(reading.root)
    ? Result.void
    : judgeCodexHomeBeforeCreation(path, reading, Option.none())

/**
 * The names of the subdirectories Program creates under `codex-home`:
 * `home` and `codex`, in that order, each when nothing is there.
 */
export const directoriesToCreate = (
  reading: CodexHomeReading,
): ReadonlyArray<string> =>
  Arr.flatten([
    Schema.is(HomeAbsent)(reading.home) ? [codexUserHomeName] : [],
    Schema.is(HomeAbsent)(reading.codex) ? [codexConfigHomeName] : [],
  ])

/**
 * Whether the reviewer's own login is there: `codex/auth.json` is a
 * regular file, not a symbolic link, a directory, a FIFO, a socket or a
 * device, as `lstat` found it under a real `codex/` (dogfood-9 owner
 * ruling 5; findings F2 and F3), and no other path names it: a login
 * hard-linked to the owner's `auth.json` would share its refresh token.
 * Its contents are never read.
 */
export const loginPresent = (reading: CodexEntryReading): boolean =>
  Schema.is(CodexEntryFound)(reading) &&
  reading.regular &&
  !reading.link &&
  reading.links === soleLink

/**
 * Passes when the configured Codex pin `configured` is the version the
 * review profile was verified on; otherwise fails with
 * {@link CodexPinUnverified} naming both (dogfood-9 owner ruling 1).
 */
export const requireVerifiedPin = (
  configured: string,
): Result.Result<void, CodexPinUnverified> =>
  configured === verifiedReviewProfile.codexVersion
    ? Result.void
    : Result.fail(
        new CodexPinUnverified({
          configured,
          verified: verifiedReviewProfile.codexVersion,
        }),
      )

/** Passes when `reasons` is empty, else fails with every reason. */
const refusedFor = (
  path: string,
  reasons: ReadonlyArray<string>,
): Result.Result<void, CodexHomeRefused> =>
  Arr.match(reasons, {
    onEmpty: () => Result.void,
    onNonEmpty: (all) =>
      Result.fail(new CodexHomeRefused({ path, reasons: all })),
  })

/**
 * A directory's reasons with the failure to create it after them, when
 * there are reasons and it failed; reasons alone otherwise, so a
 * creation that failed only because the directory appeared first is not
 * a reason.
 */
const withCreation = (
  reasons: ReadonlyArray<string>,
  failure: Option.Option<string>,
): ReadonlyArray<string> =>
  Arr.isReadonlyArrayNonEmpty(reasons)
    ? Arr.appendAll(
        reasons,
        Option.toArray(Option.map(failure, creationReason)),
      )
    : reasons

/** The reason a failed creation adds to its directory's refusal. */
const creationReason = (failure: string): string =>
  `could not be created: ${failure}`

/** The reasons one directory cannot be used, each prefixed with its label. */
const labeled = (
  label: string,
  reasons: ReadonlyArray<string>,
): ReadonlyArray<string> => Arr.map(reasons, prefixedWith(label))

/** A reason with its directory's label in front. */
const prefixedWith =
  (label: string) =>
  (reason: string): string =>
    `${label} ${reason}`

/**
 * The reasons the home's entries refuse it: each forbidden entry found,
 * then each whose presence could not be ruled out, naming the failure
 * (finding D9-REVIEW-8).
 */
const entryReasons = (reading: CodexHomeReading): ReadonlyArray<string> =>
  Arr.appendAll(
    Arr.map(reading.planted, plantedReason),
    Arr.map(reading.uninspected, uninspectedReason),
  )

/** The reason a forbidden entry refuses the home. */
const plantedReason = (relative: string): string =>
  `holds ${relative}, which the reviewer would load`

/** The reason a forbidden entry that could not be inspected refuses the home. */
const uninspectedReason = (uninspected: CodexEntryUninspected): string =>
  `could not inspect ${uninspected.entry}, which the reviewer would load if present: ${uninspected.reason}`

/** The reasons a directory that may still be created cannot be used: none when it is absent. */
const presentReasons = (reading: CodexEntryReading): ReadonlyArray<string> =>
  Schema.is(HomeAbsent)(reading) ? [] : directoryReasons(reading)

/** Every reason one directory reading cannot be used. */
const directoryReasons = (reading: CodexEntryReading): ReadonlyArray<string> =>
  Match.valueTags(reading, {
    HomeAbsent: () => ["is missing"],
    HomeUnreadable: (failed) => [`is unreadable: ${failed.reason}`],
    CodexEntryUnchecked: () => [
      "was not inspected, since the directory above it is not a real one",
    ],
    CodexEntryFound: foundReasons,
  })

/** The reasons a found directory cannot be used; its entries are allowed. */
const foundReasons = (found: CodexEntryFound): ReadonlyArray<string> =>
  Arr.flatten([
    found.link ? ["is a symbolic link"] : [],
    !found.link && !found.directory ? ["is not a directory"] : [],
    found.ownerUid === found.userUid
      ? []
      : [`is owned by uid ${String(found.ownerUid)}, not tarlatan's`],
    found.mode === privateHomeMode
      ? []
      : [`has mode ${found.mode.toString(octal)}, not 700`],
  ])
