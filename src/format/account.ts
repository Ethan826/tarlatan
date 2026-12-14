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
// mxml0ey0-tof2hb F4).
import { Array as Arr, Match, Option, String as Str } from "effect"
import {
  AccountRowKinds,
  type AccountRowKind,
  type SelfCheckResult,
  SelfCheckResults,
  type TransitionKind,
  TransitionKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../domain/account-vocabularies.ts"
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
import { Roles } from "../domain/roles.ts"
import { markdownPath } from "./account-markdown-path.ts"

/** The words of each row kind (ruling 2); a correction adds its round. */
export const rowWords: Readonly<Record<AccountRowKind, string>> = {
  [AccountRowKinds.PresentAtOpen]: "present at open",
  [AccountRowKinds.Implementer]: Roles.Implementer,
  [AccountRowKinds.Correction]: "correction",
  [AccountRowKinds.Review]: "changed during review",
  [AccountRowKinds.Change]: "logged change",
  [AccountRowKinds.Unlogged]: "between steps, unlogged",
  [AccountRowKinds.ExcludeRules]: "exclude rules changed",
}

/** The words of each reason the walk stops (ruling 3). */
export const reasonWords: Readonly<Record<UnsupportedReason, string>> = {
  [UnsupportedReasons.RetryRequested]: "retry requested",
  [UnsupportedReasons.RetryResult]: "retry result",
  [UnsupportedReasons.BackUpRequested]: "back-up requested",
  [UnsupportedReasons.BackUpResult]: "back-up result",
  [UnsupportedReasons.EndedByOwner]: "step ended by the owner",
  [UnsupportedReasons.AttemptRunning]: "attempt running",
  [UnsupportedReasons.OpenNotKept]: "tree at open not kept",
  [UnsupportedReasons.StartNotKept]: "start tree not kept",
  [UnsupportedReasons.EndNotKept]: "end tree not kept",
  [UnsupportedReasons.ChangeNotKept]: "change's tree not kept",
  [UnsupportedReasons.AttemptUnknown]: "attempt with no intent",
  [UnsupportedReasons.ChangeFromAnotherTree]:
    "change recorded from another tree",
  [UnsupportedReasons.TreeMissing]: "tree missing",
  [UnsupportedReasons.ReadFailed]: "git read failed",
  [UnsupportedReasons.ReadUndecodable]: "git read undecodable",
  [UnsupportedReasons.PathNotUtf8]: "path not UTF-8",
  [UnsupportedReasons.GitlinkChanged]: "gitlink changed",
}

/** The words of each way a path changed. */
export const transitionWords: Readonly<Record<TransitionKind, string>> = {
  [TransitionKinds.Added]: "added",
  [TransitionKinds.Deleted]: "deleted",
  [TransitionKinds.Modified]: "modified",
  [TransitionKinds.ModeOnly]: "mode changed",
  [TransitionKinds.TypeChanged]: "type changed",
  [TransitionKinds.Renamed]: "renamed",
}

/** The words of each self-check result. */
export const checkWords: Readonly<Record<SelfCheckResult, string>> = {
  [SelfCheckResults.Passed]: "passed",
  [SelfCheckResults.Failed]: "failed",
  [SelfCheckResults.NotRun]: "not run",
}

/** The account as Markdown (see the module comment). */
export const renderAccount = (account: Account): string =>
  Arr.join(
    [
      ...headerLines(account),
      "",
      "## Rows",
      "",
      ...rowLines(account),
      "",
      "## Paths",
      ...Arr.flatMap(account.paths, pathLines(account.rows)),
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
      `${String(Arr.length(link.transitions))} paths`,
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
  (rows: ReadonlyArray<AccountRow>) =>
  (history: PathHistory): ReadonlyArray<string> => [
    "",
    `### ${markdownPath(history.path)}`,
    "",
    ...Arr.map(history.entries, entryLine(rows)),
  ]

/** One row's change of a path. */
const entryLine =
  (rows: ReadonlyArray<AccountRow>) =>
  (entry: PathEntry): string =>
    `- row ${String(entry.row + 1)}, ${rowNameAt(rows, entry.row)}: ` +
    transitionText(entry.transition)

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
