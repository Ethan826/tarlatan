// The header of one record of `git diff-tree -r -z --raw --no-abbrev -M`
// (git-diff-tree(1), "Raw output format"), as `tl account` reads it
// (dogfood-40b1 ruling 4): `:<mode> <mode> <id> <id> <status>`, both ids
// full, so an abbreviated id does not decode. Each status has its own
// grammar (review mxml0ey0-tof2hb F5): only a rename has a score, always
// three digits up to 100 (git prints `%03d`); an addition has an absent
// source and a present target, a deletion the reverse, and a modification,
// a type change and a rename both sides present, a type change between two
// modes and a modification never between two equal sides. A present side
// has a mode git writes for a file, a link or a gitlink and an id that is
// not all zeros; an absent side has `000000` and the all-zeros id. A
// header that breaks any of these is `ReadUndecodable`. git's letters are
// known only here and in account-raw-diff.ts (AGENTS.md, "Closed
// vocabularies").
import {
  Array as Arr,
  Option,
  Record,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect"
import {
  type TransitionKind,
  TransitionKinds,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import { absentMode, gitlinkMode, LinkReadFailed } from "../domain/account.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/** Every decoder result. */
export type Decoded<A> = Result.Result<A, LinkReadFailed>

/** A raw header's captured fields; `score` is empty when there is none. */
const HeaderFields = Schema.Struct({
  fromMode: Schema.String,
  toMode: Schema.String,
  fromId: Schema.String,
  toId: Schema.String,
  letter: Schema.String,
  score: Schema.String,
})
/** A raw header's captured fields; see {@link HeaderFields}. */
export type HeaderFields = typeof HeaderFields.Type

/**
 * One status's rule: whether a header with its letter is well formed, and
 * the kind it gives.
 */
interface StatusRule {
  readonly valid: (fields: HeaderFields) => boolean
  readonly kind: (fields: HeaderFields) => TransitionKind
}

/** The paths a rename's record holds: its source and its target. */
export const renamePaths = 2

/** The letter of a rename. */
const renameLetter = "R"

/** The highest similarity score git prints, a percentage. */
const fullScore = 100

/**
 * The modes a present side may have with `-r`: a regular file, an
 * executable file, a symbolic link and a gitlink.
 */
const presentModes: ReadonlyArray<string> = [
  "100644",
  "100755",
  "120000",
  gitlinkMode,
]

/**
 * A raw header: a colon, the two modes (six octal digits each), the two
 * full object ids (40 or 64 lowercase hexadecimal digits each), and a
 * status letter with any score digits, separated by single spaces. The
 * score is judged by the letter's rule.
 */
const headerPattern = new RegExp(
  Str.ReducerConcat.combineAll([
    "^:(?<fromMode>[0-7]{6}) (?<toMode>[0-7]{6}) ",
    "(?<fromId>[0-9a-f]{40}|[0-9a-f]{64}) ",
    "(?<toId>[0-9a-f]{40}|[0-9a-f]{64}) (?<letter>[A-Z])(?<score>[0-9]*)$",
  ]),
)

/** A rename's score: three digits. */
const scorePattern = /^[0-9]{3}$/

/** An id of zeros only, which names no object. */
const zeroIdPattern = /^0+$/

/** Whether `mode` and `id` are a side where the path is absent. */
const absent = (mode: string, id: string): boolean =>
  mode === absentMode && zeroIdPattern.test(id)

/** Whether `mode` and `id` are a side where the path is present. */
const present = (mode: string, id: string): boolean =>
  Arr.contains(presentModes, mode) && !zeroIdPattern.test(id)

/** Whether the source side is absent and the target present. */
const added = (fields: HeaderFields): boolean =>
  absent(fields.fromMode, fields.fromId) && present(fields.toMode, fields.toId)

/** Whether the source side is present and the target absent. */
const deleted = (fields: HeaderFields): boolean =>
  present(fields.fromMode, fields.fromId) && absent(fields.toMode, fields.toId)

/** Whether both sides are present. */
const bothPresent = (fields: HeaderFields): boolean =>
  present(fields.fromMode, fields.fromId) && present(fields.toMode, fields.toId)

/** Whether the header has no score. */
const unscored = (fields: HeaderFields): boolean => Str.isEmpty(fields.score)

/** Whether the header's score is a rename's: three digits, at most 100. */
const renameScored = (fields: HeaderFields): boolean =>
  scorePattern.test(fields.score) && Number(fields.score) <= fullScore

/** Whether the two sides differ in mode or in id. */
const sidesDiffer = (fields: HeaderFields): boolean =>
  fields.fromMode !== fields.toMode || fields.fromId !== fields.toId

/**
 * The rule of git's letter: `A` added, `D` deleted, `T` type changed, `R`
 * renamed, and `M` a mode change alone when the ids are equal and the
 * modes differ, a modification otherwise. No other letter is decoded; a
 * copy, `C`, never comes without `-C`.
 */
const statusRules: Record.ReadonlyRecord<string, StatusRule> = {
  A: {
    valid: (fields) => unscored(fields) && added(fields),
    kind: () => TransitionKinds.Added,
  },
  D: {
    valid: (fields) => unscored(fields) && deleted(fields),
    kind: () => TransitionKinds.Deleted,
  },
  T: {
    valid: (fields) =>
      unscored(fields) &&
      bothPresent(fields) &&
      fields.fromMode !== fields.toMode,
    kind: () => TransitionKinds.TypeChanged,
  },
  [renameLetter]: {
    valid: (fields) => renameScored(fields) && bothPresent(fields),
    kind: () => TransitionKinds.Renamed,
  },
  M: {
    valid: (fields) =>
      unscored(fields) && bothPresent(fields) && sidesDiffer(fields),
    kind: (fields) =>
      fields.fromId === fields.toId && fields.fromMode !== fields.toMode
        ? TransitionKinds.ModeOnly
        : TransitionKinds.Modified,
  },
}

/** A header's fields, or why it does not decode. */
export const headerOf = (
  utf8: StrictUtf8,
  field: Uint8Array,
): Decoded<HeaderFields> =>
  Result.fromOption(
    pipe(
      utf8(field),
      Option.flatMap(Str.match(headerPattern)),
      Option.flatMap(groupsOf),
      Option.flatMap(Schema.decodeUnknownOption(HeaderFields)),
    ),
    () => undecodable("a header that does not parse"),
  )

/** How many paths follow a header: two for a rename, one otherwise. */
export const pathCount = (header: Decoded<HeaderFields>): number =>
  Result.match(header, {
    onFailure: () => 1,
    onSuccess: (fields) => (fields.letter === renameLetter ? renamePaths : 1),
  })

/**
 * A header's kind; ids of different lengths, another letter, or a header
 * its letter's rule refuses do not decode.
 */
export const kindOf = (fields: HeaderFields): Decoded<TransitionKind> =>
  Str.length(fields.fromId) === Str.length(fields.toId)
    ? Result.flatMap(
        Result.fromOption(Record.get(statusRules, fields.letter), () =>
          undecodable(`an unknown status ${fields.letter}`),
        ),
        ruledBy(fields),
      )
    : Result.fail(undecodable("ids of different lengths"))

/** The undecodable failure, with `detail` saying what did not decode. */
export const undecodable = (detail: string) =>
  new LinkReadFailed({ reason: UnsupportedReasons.ReadUndecodable, detail })

/** A match's named groups, which every match of the header pattern has. */
const groupsOf = (match: RegExpMatchArray) => Option.fromNullishOr(match.groups)

/** The kind `rule` gives the header's fields, when it finds them valid. */
const ruledBy =
  (fields: HeaderFields) =>
  (rule: StatusRule): Decoded<TransitionKind> =>
    rule.valid(fields)
      ? Result.succeed(rule.kind(fields))
      : Result.fail(
          undecodable(
            Str.ReducerConcat.combineAll([
              `a malformed ${fields.letter}${fields.score} header: `,
              `${fields.fromMode} ${fields.toMode} `,
              `${fields.fromId} ${fields.toId}`,
            ]),
          ),
        )
