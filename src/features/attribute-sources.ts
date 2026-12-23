// The attribute check (design "Git environment", restrictions table row
// "No attribute-driven conversion"; plan B11c, option A and the owner
// rulings of 2026-11-19). Option A reads no declaration and matches no
// path: a `.gitattributes` entry of the revision passes only as a regular
// blob of blank and comment lines, `<commonDir>/info/attributes` only when
// absent or empty, `core.attributesFile` only when unset, and the config
// only when it lists no conditional include (option R). Every other
// reading is a refusal, and a failed read is never a pass (ruling 4). A
// failed read alone stops the check as unread rather than refused, so a
// launch it stops keeps its waiver; any refusal of a source that was read
// makes the whole result a refusal, which lists the failed reads too
// (owner ruling on B11c and R01, 2026-11-20). The one exception is the
// per-target allowance of owner decision
// M09 (option a): a line of the root `.gitattributes` passes when it equals
// an allowed line once its terminator is removed. Pure and total; Program
// reads the sources through Runtime.
import { Array as Arr, Match, Option, Result, String } from "effect"
import {
  type AttributeReading,
  type AttributeRefusal,
  type AttributeRefusalReason,
  type AttributesEntryRead,
  type AttributeSource,
  type FileReading,
  type TreeEntry,
  type TreeReading,
  AttributeRefusalReasons,
  AttributeSources,
  AttributeSourcesRefused,
  AttributeSourcesUnread,
  FileKinds,
  TreeEntryTypes,
} from "../domain/attributes.ts"
import { type AttributeAllowance } from "../domain/attribute-allowance.ts"
import { type GitResult } from "../domain/tree-reading.ts"
import type { Revision } from "../domain/ids.ts"
import {
  refusal,
  configRefusal,
  treeFailure,
  entryFailure,
  exitDetail,
} from "./attribute-refusals.ts"
import {
  attributesFileName,
  allowedIn,
  blobRefusals,
} from "./attribute-lines.ts"

/** The separator between path components in a tree path. */
const pathSeparator = "/"

/** The modes of a regular blob: a file, and an executable file. */
const regularBlobModes: ReadonlyArray<string> = ["100644", "100755"]

/**
 * The exit codes of `git config --get` and `--get-regexp`: a value
 * printed, and nothing matched.
 */
const configExits = { printed: 0, unset: 1 } as const

/** The detail of a regular blob that Program did not read. */
const notRead = "not read"

/** Whether an entry's last path component is `.gitattributes`, at any depth. */
export const isAttributesEntry = (entry: TreeEntry): boolean =>
  Option.contains(
    Arr.last(String.split(entry.path, pathSeparator)),
    attributesFileName,
  )

/** Whether an entry is a regular blob: type blob with mode 100644 or 100755. */
export const isRegularBlob = (entry: TreeEntry): boolean =>
  entry.type === TreeEntryTypes.Blob &&
  Arr.contains(regularBlobModes, entry.mode)

/**
 * Judges the reading of one revision and repository (plan B11c,
 * contract). Succeeds with the revision when every `.gitattributes` entry
 * is a regular blob of blank and comment lines, `info/attributes` is
 * absent or an empty regular file, `core.attributesFile` is unset (exit
 * 1), and the `includeif.` listing matched nothing (exit 1). Otherwise
 * fails, listing every refusal in source order: with
 * `AttributeSourcesRefused` when any source that was read is refused, and
 * with `AttributeSourcesUnread` when every refusal is a failed read
 * (owner ruling on B11c and R01, 2026-11-20). A blank
 * line holds only spaces and tabs and at most a final CR; a comment line
 * begins with `#` at its first character, so an indented `#` is refused.
 * A line of the root `.gitattributes` (path exactly `.gitattributes`)
 * also passes when it equals one of `allowance.rootLines` after its
 * terminator is removed: the `\n`, and one CR before it. A last line with
 * no `\n` has no terminator, so its CR stays (decision M09, option a).
 */
export const checkAttributeSources = (
  reading: AttributeReading,
  allowance: AttributeAllowance,
): Result.Result<Revision, AttributeSourcesRefused | AttributeSourcesUnread> =>
  Arr.match(refusalsOf(reading, allowance), {
    onEmpty: () => Result.succeed(reading.revision),
    onNonEmpty: (refusals) => Result.fail(stopOf(reading.revision, refusals)),
  })

/**
 * A refusal when any refused source was read; unread when every refusal is a
 * failed read.
 */
const stopOf = (
  revision: Revision,
  refusals: Arr.NonEmptyReadonlyArray<AttributeRefusal>,
): AttributeSourcesRefused | AttributeSourcesUnread =>
  Arr.every(refusals, isReadFailure)
    ? new AttributeSourcesUnread({ revision, failures: refusals })
    : new AttributeSourcesRefused({ revision, refusals })

/**
 * Whether a refusal records a read that failed rather than what a read found.
 */
const isReadFailure = (refusal: AttributeRefusal): boolean =>
  refusal.reason === AttributeRefusalReasons.ReadFailed

/**
 * Every refusal of the reading: tree, `info/attributes`, the setting, then
 * conditional includes.
 */
const refusalsOf = (
  reading: AttributeReading,
  allowance: AttributeAllowance,
): ReadonlyArray<AttributeRefusal> =>
  Arr.flatten([
    treeRefusals(reading.tree, allowance),
    infoRefusals(reading.infoAttributes.path, reading.infoAttributes.reading),
    configRefusals(AttributeSources.AttributesFile, reading.attributesFile),
    configRefusals(
      AttributeSources.ConditionalInclude,
      reading.conditionalIncludes,
    ),
  ])

/**
 * The tree's refusals: each entry's, or one read failure for the whole tree.
 */
const treeRefusals = (
  tree: TreeReading,
  allowance: AttributeAllowance,
): ReadonlyArray<AttributeRefusal> =>
  Match.valueTags(tree, {
    TreeListed: (listed) => Arr.flatMap(listed.files, entryRefusals(allowance)),
    TreeNotListed: (failed) => [treeFailure(exitDetail(failed))],
    TreeUndecodable: (failed) => [treeFailure(failed.reason)],
  })

/** One `.gitattributes` entry's refusals: its kind, its read, or its lines. */
const entryRefusals =
  (allowance: AttributeAllowance) =>
  (file: AttributesEntryRead): ReadonlyArray<AttributeRefusal> =>
    isRegularBlob(file.entry)
      ? Option.match(file.blob, {
          onNone: () => [
            entryFailure(
              file.entry,
              AttributeRefusalReasons.ReadFailed,
              notRead,
            ),
          ],
          onSome: blobRefusals(file.entry, allowedIn(file.entry, allowance)),
        })
      : [
          entryFailure(
            file.entry,
            AttributeRefusalReasons.NotRegular,
            `${file.entry.mode} ${file.entry.type}`,
          ),
        ]

/** `info/attributes`'s refusals: none when absent or an empty regular file. */
const infoRefusals = (
  path: string,
  reading: FileReading,
): ReadonlyArray<AttributeRefusal> => {
  const refuse = (reason: AttributeRefusalReason, detail: string) => [
    refusal(
      AttributeSources.InfoAttributes,
      reason,
      Option.some(path),
      Option.none(),
      detail,
    ),
  ]
  return Match.valueTags(reading, {
    FileAbsent: () => Arr.empty(),
    FileUnreadable: (failed) =>
      refuse(AttributeRefusalReasons.ReadFailed, failed.reason),
    FileFound: (found) =>
      found.kind !== FileKinds.File
        ? refuse(AttributeRefusalReasons.NotRegular, found.kind)
        : String.isEmpty(found.content)
          ? Arr.empty()
          : refuse(AttributeRefusalReasons.Content, found.content),
  })
}

/**
 * A config read's refusals: none when nothing matched (exit 1), what it
 * printed when something did (exit 0), a read failure otherwise.
 */
const configRefusals = (
  source: AttributeSource,
  run: GitResult,
): ReadonlyArray<AttributeRefusal> => {
  if (run.exitCode === configExits.unset) return Arr.empty()
  return run.exitCode === configExits.printed
    ? [configRefusal(source, AttributeRefusalReasons.Configured, run.stdout)]
    : [
        configRefusal(
          source,
          AttributeRefusalReasons.ReadFailed,
          exitDetail(run),
        ),
      ]
}
