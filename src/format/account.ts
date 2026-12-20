// `tl account` as Markdown (dogfood-40b1 ruling 6), rendered from the one
// structure Features builds, which `--json` prints encoded by its schema:
// a header (the session, the base, the final tree, the self-check's
// result, whether the account is complete, the blind spots and, for an
// open session, that the worktree was not compared), the rows in log
// order with the row that stopped the walk last, and each path with the
// rows that changed it. A header field not known before the walk stopped
// prints as "unknown". Every path and every detail is written reversibly,
// each character unsafe on a terminal as `\u{..}` and a backslash doubled
// (domain/printable.ts), so two names that differ never print alike; each
// path is then a code span (account-markdown-path.ts), so Markdown reads
// none of it and a rename's two paths are delimited (review
// mxml0ey0-tof2hb F4). Since dogfood-40b2 the rows are followed by what
// justified each (account-justification.ts), each correction's path entry
// names the answered findings that name its path, and with `--to` the
// landing's comparison closes the account (account-landing.ts).
import { Array as Arr, Match, Option, String as Str } from "effect"
import {
  TransitionKinds,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
import type {
  PathFindings,
  RowJustification,
} from "../domain/account-justification.ts"
import {
  type Account,
  type AccountRow,
  type AtEvent,
  type AtSelfCheck,
  type PathEntry,
  type PathHistory,
  type PathTransition,
  unknownField,
  type Unsupported,
} from "../domain/account.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { whyLines } from "./account-justification.ts"
import { landingLines } from "./account-landing.ts"
import { markdownPath } from "./account-markdown-path.ts"
import {
  checkWords,
  backUpText,
  reasonWords,
  rowWords,
  transitionWords,
} from "./account-words.ts"

export {
  checkWords,
  reasonWords,
  rowWords,
  transitionWords,
} from "./account-words.ts"

/** The account as Markdown (see the module comment). */
export const renderAccount = (account: Account): string =>
  Arr.join(
    [
      ...headerLines(account),
      "",
      "## Rows",
      "",
      ...rowLines(account),
      ...whyLines(account),
      "",
      "## Paths",
      ...Arr.flatMap(account.paths, pathLines(account)),
      ...landingLines(account),
    ],
    "\n",
  )

/** The header's lines. */
const headerLines = (account: Account): ReadonlyArray<string> => [
  `# Account of session ${account.sessionId}`,
  "",
  `- Session: ${account.sessionId}, ${openWords(account)}`,
  `- Base: ${account.base}`,
  `- Final tree: ${Option.getOrElse(account.finalTree, () => unknownField)}`,
  `- Self-check: ${checkWords[account.selfCheck]}${mismatched(account)}`,
  `- Complete: ${account.complete ? "yes" : "no"}`,
  ...Arr.map(account.blindSpots, blindSpotLine),
]

/** One blind spot's line. */
const blindSpotLine = (spot: string): string => `- Not covered: ${spot}`

/** Whether the session is open, and so its worktree not compared. */
const openWords = (account: Account): string =>
  account.sessionOpen ? "open; the worktree was not compared" : "closed"

/** The paths a failed self-check found inconsistent, if any. */
const mismatched = (account: Account): string =>
  Arr.isReadonlyArrayEmpty(account.mismatches)
    ? ""
    : `; inconsistent: ${printedList(account.mismatches)}`

/** Paths as code spans, joined by commas. */
const printedList = (paths: ReadonlyArray<string>): string =>
  Arr.join(Arr.map(paths, markdownPath), ", ")

/** The rows, numbered from 1, then the row that stopped the walk. */
const rowLines = (account: Account): ReadonlyArray<string> => [
  ...Arr.map(account.rows, numberedRow),
  ...Option.toArray(Option.map(account.stop, stopText)),
]

/** One row with its number. */
const numberedRow = (row: AccountRow, index: number): string =>
  `${String(index + 1)}. ${rowText(row)}`

/** One row: what it is, where, and the trees or digests it joins. */
const rowText = (row: AccountRow): string =>
  Match.valueTags(row, {
    AccountLink: (link) =>
      `${rowName(row)}, at ${String(link.position)}${opText(link.opId)}: ` +
      `${link.fromTree} to ${link.toTree}, ` +
      `${String(Arr.length(link.transitions))} paths` +
      backUpText(link),
    ExcludeRulesChanged: (changed) =>
      `${rowName(row)}, at ${String(changed.position)}: ` +
      `${changed.fromDigest} to ${changed.toDigest}`,
  })

/** A row's words: its kind's, with a correction's round. */
const rowName = (row: AccountRow): string =>
  Match.valueTags(row, {
    AccountLink: (link) => `${rowWords[link.kind]}${roundText(link.round)}`,
    ExcludeRulesChanged: (changed) => rowWords[changed.kind],
  })

/** A correction's round, after a space; nothing for another row. */
const roundText = (round: Option.Option<number>): string =>
  Option.match(round, {
    onNone: () => "",
    onSome: (count) => ` ${String(count)}`,
  })

/** The row that stopped the walk: why, where, and what was said. */
const stopText = (stop: Unsupported): string =>
  `unsupported: ${reasonWords[stop.reason]}, at ${whereText(stop.where)}` +
  detailText(stop)

/** Where the walk stopped: an event's position and operation, or the check. */
const whereText = (where: AtEvent | AtSelfCheck): string =>
  Match.valueTags(where, {
    AtEvent: (event) => `${String(event.position)}${opText(event.opId)}`,
    AtSelfCheck: () => "the self-check's read",
  })

/** An operation, when there is one. */
const opText = (opId: Option.Option<string>): string =>
  Option.match(opId, {
    onNone: () => "",
    onSome: (operation) => ` (op ${operation})`,
  })

/**
 * A stop's detail, written reversibly, when there is one; a changed
 * gitlink's detail is its path, a code span as every path is (review
 * mxmmlu4z-2f4wyc F5).
 */
const detailText = (stop: Unsupported): string =>
  Str.isEmpty(stop.detail)
    ? ""
    : `: ${
        stop.reason === UnsupportedReasons.GitlinkChanged
          ? markdownPath(stop.detail)
          : reversiblyPrintable(stop.detail)
      }`

/** One path's section: its name, then each row that changed it. */
const pathLines =
  (account: Account) =>
  (history: PathHistory): ReadonlyArray<string> => [
    "",
    `### ${markdownPath(history.path)}`,
    "",
    ...Arr.map(history.entries, entryLine(account, history.path)),
  ]

/**
 * One row's change of `path`, then the answered findings that name the
 * path, when the row is a correction's and any does (ruling 3).
 */
const entryLine =
  (account: Account, path: string) =>
  (entry: PathEntry): string =>
    `- row ${String(entry.row + 1)}, ${rowNameAt(account.rows, entry.row)}: ` +
    transitionText(entry.transition) +
    answersText(Arr.get(account.justifications, entry.row), path)

/** The answered findings of a correction that name `path`, if any. */
const answersText = (
  justification: Option.Option<RowJustification>,
  path: string,
): string =>
  Option.match(Option.flatMap(justification, findingsNaming(path)), {
    onNone: () => "",
    onSome: answersList,
  })

/** Finding ids after "answers", written reversibly. */
const answersList = (ids: ReadonlyArray<string>): string =>
  `; answers ${Arr.join(Arr.map(ids, reversiblyPrintable), ", ")}`

/** The answered findings of a correction's justification naming `path`. */
const findingsNaming =
  (path: string) =>
  (justification: RowJustification): Option.Option<ReadonlyArray<string>> =>
    Match.valueTags(justification, {
      CorrectionJustified: (correction) =>
        Option.map(Arr.findFirst(correction.paths, isPath(path)), findingsOf),
      TaskJustified: () => Option.none(),
      ChangeJustified: () => Option.none(),
      BackUpJustified: () => Option.none(),
      NotJustified: () => Option.none(),
    })

/** Whether a correction's path entry is `path`'s. */
const isPath =
  (path: string) =>
  (named: PathFindings): boolean =>
    named.path === path

/** A path entry's findings. */
const findingsOf = (named: PathFindings): ReadonlyArray<string> =>
  named.findings

/** The words of the row at `index`. */
const rowNameAt = (rows: ReadonlyArray<AccountRow>, index: number): string =>
  Option.match(Arr.get(rows, index), {
    onNone: () => unknownField,
    onSome: rowName,
  })

/** A change: how, both modes and ids, and a rename's two paths. */
const transitionText = (transition: PathTransition): string =>
  `${transitionWords[transition.kind]} ` +
  `${transition.fromMode} ${transition.fromId} to ` +
  `${transition.toMode} ${transition.toId}${renameText(transition)}`

/** A rename's source and target, each a code span; nothing otherwise. */
const renameText = (transition: PathTransition): string =>
  transition.kind === TransitionKinds.Renamed
    ? `, from ${markdownPath(transition.fromPath)} ` +
      `to ${markdownPath(transition.toPath)}`
    : ""
