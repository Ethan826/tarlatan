// The restore's pure judgments (v0.2.0 design, "The restore", step 1;
// dogfood-8 owner ruling 7; the oracle's `precheck` in
// `research/v0.2.0-restore-oracle/restore_oracle_v5.py`, review I4).
// Pre-check 1 compares the ignore sources: every `.gitignore` of the
// worktree's fresh snapshot against the target's, and finds a
// `.gitignore` that is itself ignored. Pre-check 2 finds the ignored
// files the restore's `read-tree --reset -u` would remove without
// aborting: one whose own path is any entry of the target, a tree
// included, or one of whose proper ancestors is a non-tree entry of it.
//
// Every judgment compares paths under a conservative equivalence, a
// {@link PathKey} the caller passes (owner ruling R2 on review 2 F1):
// both paths in Unicode canonical composition (NFC) and, when the
// worktree's `core.ignorecase` is true, also case-folded, by a full fold
// that equates `σ` and `ς`, and `ß` and `ss` (review 3 F2). On such a
// worktree git resolves a target file `e` to an existing directory `E` and
// removes it, an ignored `E/keep.log` with it, so `E` and `e` must
// collide; and a volume that ignores normalization (APFS) resolves a
// composed `é` and a decomposed `e` with a combining accent to one path,
// whatever `core.precomposeunicode` says, so they collide under either
// key. Pre-check 1 compares each ignore file at its exact path, never one
// spelling for a whole equivalence group, and refuses a tree that holds
// two ignore files the key makes one path (review 3 F1). Refusing more
// often than strictly needed is acceptable; losing an ignored file is not.
import { Array as Arr, Option, String } from "effect"
import { type TreeEntry, TreeEntryTypes } from "../domain/attributes.ts"

/**
 * A path's key under the worktree's path equivalence: two paths are the
 * same path on disk when their keys are equal.
 */
export type PathKey = (path: string) => string

/** The name of a directory's ignore file. */
const ignoreFileName = ".gitignore"

/** The separator between a path's components. */
const pathSeparator = "/"

/**
 * Case-folded paths, for a worktree whose `core.ignorecase` is true: a
 * conservative full fold (review 3 F2), the NFC form upper-cased, then
 * lower-cased, then composed again, since case mapping can leave a
 * sequence that is not composed. Upper-casing first applies the full
 * mappings that lowercasing alone misses: `ς` and `σ` both become `Σ`,
 * then `σ`, and `ß` becomes `SS`, then `ss`. It folds at least every pair
 * git's ASCII comparison folds and those pairs of Unicode case folding,
 * so it can only refuse more often.
 */
export const caseFoldedPathKey: PathKey = (path) =>
  composed(String.toLowerCase(String.toUpperCase(composed(path))))

/**
 * The `.gitignore` paths that differ between the worktree's snapshot
 * `current` and the target `target` (each `ls-tree -r`): every ignore file
 * of each tree, a `.gitignore` under `key`, compared with the entry at
 * exactly the same path in the other (review 3 F1), and named when that
 * entry is absent or another blob or mode. A path is named once, those of
 * `current` first. Under different rules `git clean -fd` judges "ignored"
 * by the target's and deletes a file the current rules ignore (the
 * oracle's run 2). Comparing every path, never one spelling for a whole
 * equivalence group, keeps an unchanged spelling from hiding a changed one.
 */
export const differingIgnoreFiles = (
  current: ReadonlyArray<TreeEntry>,
  target: ReadonlyArray<TreeEntry>,
  key: PathKey,
): ReadonlyArray<string> =>
  Arr.dedupe(
    Arr.appendAll(
      unmatchedIgnoreFiles(current, target, key),
      unmatchedIgnoreFiles(target, current, key),
    ),
  )

/**
 * The `.gitignore` paths of `current` or of `target` that share their key
 * with another, distinct `.gitignore` path of the same tree: an ambiguous
 * group, which the worktree's volume may hold as one file (review 3 F1).
 * The restore refuses any, touching nothing: which spelling's rules git
 * would read cannot be told. A path is named once, those of `current`
 * first.
 */
export const ambiguousIgnoreFiles = (
  current: ReadonlyArray<TreeEntry>,
  target: ReadonlyArray<TreeEntry>,
  key: PathKey,
): ReadonlyArray<string> =>
  Arr.dedupe(Arr.appendAll(ambiguousIn(current, key), ambiguousIn(target, key)))

/**
 * The ignored files that are `.gitignore` files themselves under `key`:
 * such a file is in no snapshot, so {@link differingIgnoreFiles} cannot
 * see it.
 */
export const selfIgnoredIgnoreFiles = (
  ignored: ReadonlyArray<string>,
  key: PathKey,
): ReadonlyArray<string> =>
  Arr.filter(ignored, (path) => isIgnoreFile(path, key))

/**
 * The ignored files of `ignored` that collide with the target `target`
 * (`ls-tree -r -t`, trees included), paths compared under `key`: the
 * file's own path is any entry of the target, or a proper ancestor is an
 * entry that is not a tree. The oracle's `precheck`, which `read-tree
 * --reset -u` makes necessary: "updates leading to loss of working tree
 * changes or untracked files or directories will not abort"
 * (git-read-tree(1)).
 */
export const collidingIgnoredFiles = (
  ignored: ReadonlyArray<string>,
  target: ReadonlyArray<TreeEntry>,
  key: PathKey,
): ReadonlyArray<string> =>
  Arr.filter(
    ignored,
    (path) =>
      Option.isSome(entryAt(target, path, key)) ||
      Arr.some(properAncestors(path), (ancestor) =>
        Arr.some(target, (entry) => isFileAt(entry, ancestor, key)),
      ),
  )

// `composed` stays above `normalizedPathKey`, which is built from it as the
// module loads.
/** The Unicode canonical composition (NFC) of a path. */
const composed = String.normalize("NFC")

/**
 * Normalized paths, for a worktree where case matters: a path's key is
 * its NFC form, so a composed and a decomposed spelling of one name are
 * one path (owner ruling R2).
 */
export const normalizedPathKey: PathKey = composed

/** A path's last component. */
const baseName = (path: string): string =>
  Option.getOrElse(Arr.last(String.split(path, pathSeparator)), () => path)

/** Whether `path` names an ignore file under `key`. */
const isIgnoreFile = (path: string, key: PathKey): boolean =>
  key(baseName(path)) === key(ignoreFileName)

/**
 * Whether two entries are the same object at the same mode and exactly the same
 * path.
 */
const sameEntry = (left: TreeEntry, right: TreeEntry): boolean =>
  left.path === right.path &&
  left.mode === right.mode &&
  left.object === right.object

/** The entry of `entries` whose path is `path` under `key`, if any. */
const entryAt = (
  entries: ReadonlyArray<TreeEntry>,
  path: string,
  key: PathKey,
): Option.Option<TreeEntry> =>
  Arr.findFirst(entries, (entry) => key(entry.path) === key(path))

/** The paths of the ignore files of `entries` under `key`, in their order. */
const ignoreFilePaths = (
  entries: ReadonlyArray<TreeEntry>,
  key: PathKey,
): ReadonlyArray<string> =>
  Arr.filter(
    Arr.map(entries, (entry) => entry.path),
    (path) => isIgnoreFile(path, key),
  )

/**
 * The paths of the ignore files of `from` that `to` does not hold as the
 * same object at the same mode at exactly the same path.
 */
const unmatchedIgnoreFiles = (
  from: ReadonlyArray<TreeEntry>,
  to: ReadonlyArray<TreeEntry>,
  key: PathKey,
): ReadonlyArray<string> =>
  Arr.map(
    Arr.filter(
      Arr.filter(from, (entry) => isIgnoreFile(entry.path, key)),
      (entry) => !Arr.some(to, (other) => sameEntry(entry, other)),
    ),
    (entry) => entry.path,
  )

/**
 * The ignore file paths of `entries` whose key another, distinct ignore file
 * path there shares.
 */
const ambiguousIn = (
  entries: ReadonlyArray<TreeEntry>,
  key: PathKey,
): ReadonlyArray<string> => {
  const paths = ignoreFilePaths(entries, key)
  return Arr.filter(paths, (path) =>
    Arr.some(paths, (other) => other !== path && key(other) === key(path)),
  )
}

/** The proper ancestors of `path`: `a` and `a/b` for `a/b/c`. */
const properAncestors = (path: string): ReadonlyArray<string> =>
  Arr.dropRight(
    Arr.drop(
      Arr.scan(String.split(path, pathSeparator), String.empty, joinedPath),
      1,
    ),
    1,
  )

/**
 * `prefix` with one more component; the first component alone when `prefix` is
 * empty.
 */
const joinedPath = (prefix: string, part: string): string =>
  String.isEmpty(prefix) ? part : `${prefix}${pathSeparator}${part}`

/**
 * Whether `entry` is not a tree and sits at `path` under `key`. Every
 * entry is asked, not only the first match: a target may spell one path
 * twice in different cases, a tree and a file.
 */
const isFileAt = (entry: TreeEntry, path: string, key: PathKey): boolean =>
  entry.type !== TreeEntryTypes.Tree && key(entry.path) === key(path)
