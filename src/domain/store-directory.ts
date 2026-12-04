// The directories tarlatan's stores live in (dogfood-1 finding): the
// configured state directory, which holds the project log, the lock and
// the target binding, and the ledger directory, which holds the owner's
// shared ledger. A command that writes there creates a missing one itself,
// one directory with mode 0700, as it creates git's private HOME. Program
// resolves the configured path first, as the layout check does, so a
// symbolic link to a directory is followed and the directory it names is
// used (owner ruling, dogfood-2). Runtime reads what is at the resolved
// path without following a link; Features decides whether to create the
// directory, use it or refuse it.
import { Schema } from "effect"

const storeDirectoryAbsentClass = Schema.TaggedClass<StoreDirectoryAbsent>()
/**
 * Nothing is at the path. `parentPresent` says whether its parent
 * directory exists, following a link; only then may tarlatan create it.
 */
export class StoreDirectoryAbsent extends storeDirectoryAbsentClass(
  "StoreDirectoryAbsent",
  {
    parentPresent: Schema.Boolean,
  },
) {}

const storeDirectoryFoundClass = Schema.TaggedClass<StoreDirectoryFound>()
/**
 * What `lstat` found at the path: whether it is a symbolic link, and whether it
 * is a directory.
 */
export class StoreDirectoryFound extends storeDirectoryFoundClass(
  "StoreDirectoryFound",
  {
    link: Schema.Boolean,
    directory: Schema.Boolean,
  },
) {}

const storeDirectoryUnreadableClass =
  Schema.TaggedClass<StoreDirectoryUnreadable>()
/**
 * The path could not be inspected, or `mkdir` failed there; `reason` is the
 * error's message.
 */
export class StoreDirectoryUnreadable extends storeDirectoryUnreadableClass(
  "StoreDirectoryUnreadable",
  { reason: Schema.String },
) {}

const storeDirectoryModeUnsetClass =
  Schema.TaggedClass<StoreDirectoryModeUnset>()
/**
 * `mkdir` made the directory but `chmod` could not set its mode to 0700,
 * so its mode may be the umask's; `reason` is the error's message. Unlike
 * a failed `mkdir`, this is never settled by reading the path again.
 */
export class StoreDirectoryModeUnset extends storeDirectoryModeUnsetClass(
  "StoreDirectoryModeUnset",
  { reason: Schema.String },
) {}

/**
 * How creating a store directory failed: at `mkdir`, or at `chmod` after
 * `mkdir` succeeded.
 */
export type StoreDirectoryCreationFailed =
  StoreDirectoryUnreadable | StoreDirectoryModeUnset

/** One reading of a store directory's path. */
export const StoreDirectoryReading = Schema.Union([
  StoreDirectoryAbsent,
  StoreDirectoryFound,
  StoreDirectoryUnreadable,
])
/**
 * One reading of a store directory's path; see {@link StoreDirectoryReading}.
 */
export type StoreDirectoryReading = typeof StoreDirectoryReading.Type

const createStoreDirectoryClass = Schema.TaggedClass<CreateStoreDirectory>()
/**
 * Nothing is at the path and its parent exists: tarlatan creates the directory.
 */
export class CreateStoreDirectory extends createStoreDirectoryClass(
  "CreateStoreDirectory",
  {},
) {}

/**
 * A real directory is at the path: tarlatan uses it as it is and never changes
 * its mode.
 */
export class UseStoreDirectory extends Schema.TaggedClass<UseStoreDirectory>()(
  "UseStoreDirectory",
  {},
) {}

/** What a command does with a store directory before it writes there. */
export const StoreDirectoryAction = Schema.Union([
  CreateStoreDirectory,
  UseStoreDirectory,
])
/**
 * What a command does with a store directory; see {@link StoreDirectoryAction}.
 */
export type StoreDirectoryAction = typeof StoreDirectoryAction.Type

const directoryParentMissingClass =
  Schema.TaggedError<StoreDirectoryParentMissing>()
/**
 * The store directory `directory` is missing and so is its parent
 * `parent`. Tarlatan creates only the last component, so nothing was
 * created; the owner makes the parent.
 */
export class StoreDirectoryParentMissing extends directoryParentMissingClass(
  "StoreDirectoryParentMissing",
  { directory: Schema.String, parent: Schema.String },
) {}

const storeDirectoryRefusedClass = Schema.TaggedError<StoreDirectoryRefused>()
/**
 * The store directory at `directory`, its resolved path, may not be used:
 * it is not a directory, it could not be read or created, its mode could
 * not be set to 0700 after tarlatan created it, or it is still missing
 * after tarlatan tried to create it. It is a symbolic link only when one
 * appeared there after the path was resolved. `reason` says which.
 * Nothing that was at the path before was changed.
 */
export class StoreDirectoryRefused extends storeDirectoryRefusedClass(
  "StoreDirectoryRefused",
  {
    directory: Schema.String,
    reason: Schema.String,
  },
) {}
