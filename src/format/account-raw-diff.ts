// Decoder for `git diff-tree -r -z --raw --no-abbrev -M <from> <to>`, the
// read of one link of `tl account` (dogfood-40b1 ruling 4). In git's raw
// format with -z (git-diff-tree(1), "Raw output format") each record is a
// header `:<mode> <mode> <id> <id> <status>` ending in a NUL
// (account-raw-header.ts), then its path ending in a NUL, or for a rename
// (`R` and a score) its source and its target, each ending in a NUL.
// Paths are the bytes git printed, decoded one by one with the injected
// strict UTF-8 decoder, so two names that differ in bytes never become
// one; a path that is not UTF-8 is its own failure, `PathNotUtf8`.
// Everything else that does not decode (no final NUL, a bad header, an
// abbreviated id, an unknown status, a copy, an empty path, a record cut
// short) fails the whole read as `ReadUndecodable`, never as a shorter
// list.
import { Array as Arr, Iterable, Option, Result } from "effect"
import {
  type TransitionKind,
  TransitionKinds,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import { LinkReadFailed, type PathTransition } from "../domain/account.ts"
import {
  type Decoded,
  type HeaderFields,
  headerOf,
  kindOf,
  pathCount,
  renamePaths,
  undecodable,
} from "./account-raw-header.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/** Where the next header is, and the record a header field starts. */
type Placed = [number, Option.Option<Decoded<PathTransition>>]

/** The byte that ends every field. */
const nulByte = 0

/**
 * Decodes the bytes git printed into the link's changes, in git's order
 * (see the module comment), each path decoded by `utf8`. Empty output is
 * no change.
 */
export const decodeAccountDiff =
  (utf8: StrictUtf8) =>
  (bytes: Uint8Array): Decoded<ReadonlyArray<PathTransition>> =>
    Result.flatMap(fieldsOf(bytes), recordsOf(utf8))

/**
 * The NUL-terminated fields of `bytes`, each without its NUL; empty output
 * has none, and output whose last byte is not a NUL is refused.
 */
const fieldsOf = (bytes: Uint8Array): Decoded<ReadonlyArray<Uint8Array>> => {
  const ends = Arr.fromIterable(Iterable.filterMap(bytes, nulAt))
  const starts = Arr.prepend(Arr.map(ends, afterEnd), 0)
  const terminated =
    bytes.byteLength === 0 ||
    Option.contains(Arr.last(ends), bytes.byteLength - 1)
  return terminated
    ? Result.succeed(Arr.zipWith(starts, ends, fieldBetween(bytes)))
    : Result.fail(undecodable("the output does not end in a NUL"))
}

/** The index after a NUL, where the next field starts. */
const afterEnd = (end: number): number => end + 1

/** The index of a NUL byte, and nothing for any other byte. */
const nulAt = (byte: number, index: number) =>
  byte === nulByte ? Result.succeed(index) : Result.failVoid

/** The bytes of `bytes` from `start` up to, not including, `end`. */
const fieldBetween =
  (bytes: Uint8Array) =>
  (start: number, end: number): Uint8Array =>
    bytes.subarray(start, end)

/**
 * The records of `fields` in one pass: each header starts a record of one
 * path, or two for a rename, and the next header follows its last path.
 * The first record that does not decode fails them all.
 */
const recordsOf =
  (utf8: StrictUtf8) =>
  (
    fields: ReadonlyArray<Uint8Array>,
  ): Decoded<ReadonlyArray<PathTransition>> => {
    const [, records] = Arr.mapAccum(fields, 0, recordAt(utf8, fields))
    return Result.all(Arr.getSomes(records))
  }

/**
 * The record whose header is the field at `index`, when that is where the
 * next header is (`next`), with where the header after it is.
 */
const recordAt =
  (utf8: StrictUtf8, fields: ReadonlyArray<Uint8Array>) =>
  (next: number, field: Uint8Array, index: number): Placed =>
    index === next
      ? headerRecord(utf8, fields, index, field)
      : [next, Option.none()]

/** The record whose header is `field`, at `index`, and the next header's. */
const headerRecord = (
  utf8: StrictUtf8,
  fields: ReadonlyArray<Uint8Array>,
  index: number,
  field: Uint8Array,
): Placed => {
  const header = headerOf(utf8, field)
  return [
    index + 1 + pathCount(header),
    Option.some(recordOf(utf8, fields, index, header)),
  ]
}

/** One record: a header that decodes, then its path or paths. */
const recordOf = (
  utf8: StrictUtf8,
  fields: ReadonlyArray<Uint8Array>,
  index: number,
  header: Decoded<HeaderFields>,
): Decoded<PathTransition> =>
  Result.flatMap(header, (parsed) =>
    Result.flatMap(kindOf(parsed), (kind) =>
      Result.map(
        pathsOf(utf8, fields, index, kind === TransitionKinds.Renamed),
        transitionOf(parsed, kind),
      ),
    ),
  )

/** The change a header of `kind` and its two paths make. */
const transitionOf =
  (fields: HeaderFields, kind: TransitionKind) =>
  ([fromPath, toPath]: readonly [string, string]): PathTransition => ({
    kind,
    fromPath,
    toPath,
    fromMode: fields.fromMode,
    toMode: fields.toMode,
    fromId: fields.fromId,
    toId: fields.toId,
  })

/**
 * The source and target paths of the record whose header is at `index`:
 * the two fields after it for a rename, the one field twice otherwise.
 */
const pathsOf = (
  utf8: StrictUtf8,
  fields: ReadonlyArray<Uint8Array>,
  index: number,
  renamed: boolean,
): Decoded<readonly [string, string]> =>
  Result.flatMap(pathAt(utf8, fields, index + 1), (source) =>
    renamed
      ? Result.map(
          pathAt(utf8, fields, index + renamePaths),
          pairedWith(source),
        )
      : Result.succeed(pairedWith(source)(source)),
  )

/** A source path and a target path, as a pair. */
const pairedWith =
  (source: string) =>
  (target: string): readonly [string, string] => [source, target]

/** The path in the field at `index`: present, not empty and UTF-8. */
const pathAt = (
  utf8: StrictUtf8,
  fields: ReadonlyArray<Uint8Array>,
  index: number,
): Decoded<string> =>
  Option.match(Arr.get(fields, index), {
    onNone: () => Result.fail(undecodable("a header ends before its path")),
    onSome: (field) =>
      field.byteLength === 0
        ? Result.fail(undecodable("an empty path"))
        : Result.fromOption(utf8(field), () => notUtf8(index)),
  })

/** The failure for a path that is not UTF-8, in field `index`. */
const notUtf8 = (index: number) =>
  new LinkReadFailed({
    reason: UnsupportedReasons.PathNotUtf8,
    detail: `the path in field ${String(index)} of git's output`,
  })
