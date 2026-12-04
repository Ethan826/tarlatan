// Decoder for the exit code of `git cat-file -e <oid>` (git-cat-file(1),
// `-e`; dogfood-8a3 ruling 1): the per-ref lookup that tells a ref whose
// object exists from one whose object is missing, as a value, so one
// missing object never fails the listing of the others. With a full object
// id git parses the name without reading the object, then exits 0 when the
// object exists and is valid and 1 when it does not; any other exit, such
// as 128 for a name git cannot parse, is no answer, and the caller fails
// with git's stderr rather than guess.
import { Option } from "effect"

/** The exit code of `git cat-file -e` for an object that exists. */
const presentExit = 0

/**
 * The exit code of `git cat-file -e` for a well-formed id whose object is
 * missing.
 */
const missingExit = 1

/**
 * Whether the object `git cat-file -e` asked about exists, from its exit
 * code: some true on exit 0, some false on exit 1 (the object is missing),
 * none on any other exit, which says nothing about the object.
 */
export const decodeObjectPresence = (
  exitCode: number,
): Option.Option<boolean> =>
  exitCode === presentExit
    ? Option.some(true)
    : exitCode === missingExit
      ? Option.some(false)
      : Option.none()
