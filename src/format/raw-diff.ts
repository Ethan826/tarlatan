// Decoder for `git diff-tree -r -z --no-renames <current> <snapshot>`, the
// paths a drift names and a logged change records (dogfood-22 ruling 7).
// In git's raw format with -z (git-diff-tree(1), "Raw output format")
// each record is a header `:<mode> <mode> <id> <id> <letter>` ending in a
// NUL, then the path ending in a NUL, verbatim. `--no-renames` keeps
// renames and copies out, so each record has one path. The decoder is
// strict: output that is not empty and not NUL-terminated, a header that
// does not parse, an unknown letter, an empty path or a record cut short
// makes the whole output undecodable, never a shorter list. git's letters
// are known only here (AGENTS.md, "Closed vocabularies").
import {
  Array,
  Formatter,
  Option,
  Record,
  Result,
  Schema,
  String,
  pipe,
} from "effect"
import {
  type PathChange,
  type PathChangeStatus,
  PathChangeStatuses,
} from "../domain/change-events.ts"

/** Every decoder result. */
type Decoded<A> = Result.Result<A, RawDiffUndecodable>

const rawDiffUndecodableClass = Schema.TaggedError<RawDiffUndecodable>()
/** `git diff-tree -r -z --no-renames` output that does not decode. */
export class RawDiffUndecodable extends rawDiffUndecodableClass(
  "RawDiffUndecodable",
  { reason: Schema.String },
) {}

/** The byte that ends every field. */
const fieldEnd = "\0"

/** A mode in a raw header: six octal digits. */
const modeLayout = "[0-7]{6}"

/** An object id in a raw header: 40 or 64 lowercase hexadecimal digits. */
const idLayout = "[0-9a-f]{40}|[0-9a-f]{64}"

/**
 * A raw header: a colon, the two modes, the two object ids and a status
 * (a capital letter, then any score digits), separated by single spaces.
 * The status is checked apart, so an unknown one is named in the failure.
 */
const headerPattern = new RegExp(
  String.ReducerConcat.combineAll([
    `^:(?<sourceMode>${modeLayout}) (?<targetMode>${modeLayout}) `,
    `(?<sourceId>${idLayout}) (?<targetId>${idLayout}) `,
    "(?<letter>[A-Z][0-9]*)$",
  ]),
)

/** A raw header's captured fields. */
const HeaderFields = Schema.Struct({
  sourceMode: Schema.String,
  targetMode: Schema.String,
  sourceId: Schema.String,
  targetId: Schema.String,
  letter: Schema.String,
})
/** A raw header's captured fields; see {@link HeaderFields}. */
type HeaderFields = typeof HeaderFields.Type

/** How one letter's status is read from the header's fields. */
type StatusRule = (fields: HeaderFields) => PathChangeStatus

/**
 * The status git's letter gives, from the header's fields: `A` added,
 * `D` deleted, `T` type changed, `M` modified or, with equal ids and
 * different modes, a mode change alone. git's letters are known only here.
 */
const letterStatuses: Record.ReadonlyRecord<string, StatusRule> = {
  A: () => PathChangeStatuses.Added,
  D: () => PathChangeStatuses.Deleted,
  T: () => PathChangeStatuses.TypeChanged,
  M: (fields) => modifiedStatus(fields),
}

/** The fields of one record: its header, then its path. */
const recordFields = 2

/**
 * Decodes the output of `git diff-tree -r -z --no-renames` into its paths
 * in git's order, each with its {@link PathChangeStatus}: `A` added, `D`
 * deleted, `T` type changed, `M` with equal ids and different modes mode
 * changed, and any other `M` modified. Empty output is no paths. Fails
 * with {@link RawDiffUndecodable} on output that does not end in a NUL, a
 * header that does not parse, any other letter (a rename's `R100`, `C`,
 * `U`), ids of different lengths, an empty path, or a header without its
 * path.
 */
export const decodeRawDiff = (
  output: string,
): Result.Result<ReadonlyArray<PathChange>, RawDiffUndecodable> =>
  Result.flatMap(fieldsOf(output), recordsOf)

/** The NUL-terminated fields of `output`; empty output has none. */
const fieldsOf = (output: string): Decoded<ReadonlyArray<string>> =>
  String.isEmpty(output) || String.endsWith(fieldEnd)(output)
    ? Result.succeed(Array.dropRight(String.split(output, fieldEnd), 1))
    : Result.fail(undecodable("the output does not end in a NUL"))

/**
 * The records of `fields`, paired header and path in git's order, in one
 * pass that reads each field by its index and copies nothing (`chunksOf`
 * copies the remaining suffix per chunk, which is quadratic; F1 of review
 * mxbvqw33-4dt0dy); the first record that does not decode fails them all.
 */
const recordsOf = (
  fields: ReadonlyArray<string>,
): Decoded<ReadonlyArray<PathChange>> =>
  Result.all(Array.getSomes(Array.map(fields, recordStartingAt(fields))))

/**
 * The record whose header is the field at `index`, when that field starts
 * a record (every `recordFields`-th one); none for a path field.
 */
const recordStartingAt =
  (fields: ReadonlyArray<string>) =>
  (header: string, index: number): Option.Option<Decoded<PathChange>> =>
    index % recordFields === 0
      ? Option.some(recordOf(header, Array.get(fields, index + 1)))
      : Option.none()

/** One record: a header that parses, then a non-empty path. */
const recordOf = (
  header: string,
  path: Option.Option<string>,
): Decoded<PathChange> =>
  Result.flatMap(headerStatusOf(header), (status) => pathChangeOf(status, path))

/** A header's status; text that does not parse is refused. */
const headerStatusOf = (header: string): Decoded<PathChangeStatus> =>
  pipe(
    headerFieldsOf(header),
    Result.fromOption(() => undecodable(`a bad header ${quoted(header)}`)),
    Result.flatMap(statusOf),
  )

/** A header's captured fields, none when it does not match the layout. */
const headerFieldsOf = (header: string): Option.Option<HeaderFields> =>
  pipe(
    String.match(headerPattern)(header),
    Option.flatMap(groupsOf),
    Option.flatMap(Schema.decodeUnknownOption(HeaderFields)),
  )

/** A match's named groups, which every match of the header pattern has. */
const groupsOf = (match: RegExpMatchArray) => Option.fromNullishOr(match.groups)

/**
 * The status a parsed header gives (see {@link decodeRawDiff}); ids of
 * different lengths or an unknown letter are refused.
 */
const statusOf = (fields: HeaderFields): Decoded<PathChangeStatus> =>
  String.length(fields.sourceId) === String.length(fields.targetId)
    ? pipe(
        Record.get(letterStatuses, fields.letter),
        Option.map(appliedTo(fields)),
        Result.fromOption(() =>
          undecodable(`unknown status ${quoted(fields.letter)}`),
        ),
      )
    : Result.fail(undecodable("ids of different lengths"))

/** A letter's status rule applied to the header's fields. */
const appliedTo =
  (fields: HeaderFields) =>
  (rule: StatusRule): PathChangeStatus =>
    rule(fields)

/**
 * A modification: of the mode alone when the ids are equal and the modes
 * differ, otherwise of the contents.
 */
const modifiedStatus = (fields: HeaderFields): PathChangeStatus =>
  fields.sourceId === fields.targetId && fields.sourceMode !== fields.targetMode
    ? PathChangeStatuses.ModeChanged
    : PathChangeStatuses.Modified

/**
 * The record at `status` with its path: none when the output stopped
 * after the header, which is refused, as is an empty path.
 */
const pathChangeOf = (
  status: PathChangeStatus,
  path: Option.Option<string>,
): Decoded<PathChange> =>
  Option.match(path, {
    onNone: () => Result.fail(undecodable("a header ends before its path")),
    onSome: (found) => nonEmptyPathChange(status, found),
  })

/** The record at `status` and `path`, provided the path is not empty. */
const nonEmptyPathChange = (
  status: PathChangeStatus,
  path: string,
): Decoded<PathChange> =>
  String.isEmpty(path)
    ? Result.fail(undecodable("an empty path"))
    : Result.succeed({ path, status })

/** A field's text quoted as a JSON string, so a NUL or newline shows. */
const quoted = (text: string) => Formatter.formatJson(text)

/** The failure, with `reason` saying what did not decode. */
const undecodable = (reason: string) => new RawDiffUndecodable({ reason })
