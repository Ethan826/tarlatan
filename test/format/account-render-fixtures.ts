// Accounts for the renderer's tests (dogfood-40b1 ruling 6): one with a
// row of every kind and paths that only a reversible writing keeps apart,
// and one stopped account per unsupported reason.
import { Option, Record } from "effect"
import {
  AccountRowKinds,
  type AccountRowKind,
  SelfCheckResults,
  TransitionKinds,
  type UnsupportedReason,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import {
  Account,
  accountBlindSpots,
  AccountLink,
  AtEvent,
  AtSelfCheck,
  ExcludeRulesChanged,
  type PathTransition,
  Unsupported,
} from "../../src/domain/account.ts"
import { BackUpToOpen, LogPosition } from "../../src/domain/events.ts"
import { pathHistories } from "../../src/features/account-check.ts"
import {
  base,
  emptyDigest,
  op,
  otherDigest,
  treeOf,
  accountSession,
} from "../features/account-fixtures.ts"
import { blob } from "../program/account-fake-git.ts"

/** Paths a lossy or irreversible writing would merge or garble. */
export const awkwardPaths = [
  "café",
  "café",
  "tab\there",
  "line\nbreak",
  "back\\slash",
  "literal \\u{9}",
  "escape \u001b[31m",
]

/** An addition of `path`. */
const added = (path: string): PathTransition => ({
  kind: TransitionKinds.Added,
  fromPath: path,
  toPath: path,
  fromMode: "000000",
  toMode: "100644",
  fromId: "0".repeat(40),
  toId: blob("a"),
})

/** A rename from `from` to `to`. */
const renamed = (from: string, to: string): PathTransition => ({
  kind: TransitionKinds.Renamed,
  fromPath: from,
  toPath: to,
  fromMode: "100644",
  toMode: "100644",
  fromId: blob("a"),
  toId: blob("b"),
})

/** A link of `kind` at `position`, op n, adding `paths`. */
const link = (
  kind: AccountRowKind,
  position: number,
  n: number,
  transitions: ReadonlyArray<PathTransition>,
) =>
  new AccountLink({
    kind,
    position: LogPosition.make(position),
    opId: Option.some(op(n)),
    round: kind === AccountRowKinds.Correction ? Option.some(2) : Option.none(),
    fromTree: treeOf("1"),
    toTree: treeOf("2"),
    transitions,
    ...(kind === AccountRowKinds.BackUp
      ? {
          backUp: {
            target: new BackUpToOpen(),
            note: "restore",
            requestedAt: LogPosition.make(position - 1),
            keepCount: false,
          },
        }
      : {}),
  })

/** Whether a row kind is a link's. */
const isLinkKind = (kind: AccountRowKind) =>
  kind !== AccountRowKinds.ExcludeRules

/** The link kinds, each once. */
const linkKinds = Record.values(AccountRowKinds).filter(isLinkKind)

/** The link of the kind at `index`, at position 10 and on, adding a path. */
const rowOfKind = (kind: AccountRowKind, index: number) =>
  link(kind, index + 10, index + 1, [added(awkwardPaths[index] ?? "extra")])

/** Every row kind once: each link kind adds one awkward path. */
export const everyRow = [
  ...linkKinds.map(rowOfKind),
  new ExcludeRulesChanged({
    kind: AccountRowKinds.ExcludeRules,
    position: LogPosition.make(30),
    fromDigest: emptyDigest,
    toDigest: otherDigest,
  }),
  link(AccountRowKinds.Change, 31, 31, [
    renamed(awkwardPaths[6] ?? "old", "new"),
  ]),
]

/**
 * Paths that Markdown, read as Markdown, would merge or cut (review
 * mxml0ey0-tof2hb F4): a heading's closing `#`, an entity, emphasis,
 * backticks, spaces at either end or alone, and a literal ` to `.
 */
export const markdownPaths = [
  "a.txt",
  "a.txt #",
  "a&b",
  "a&amp;b",
  "*em*",
  "`tick`",
  "``",
  " lead",
  "trail ",
  "   ",
  "x to y",
]

/** A link adding each Markdown path, and a rename across ` to `. */
export const markdownRows = [
  link(AccountRowKinds.Change, 32, 32, markdownPaths.map(added)),
  link(AccountRowKinds.Change, 33, 33, [renamed("x to y", "to z")]),
]

/** An account of `rows`, stopped by `stop` when given. */
export const accountWith = (
  rows: Account["rows"],
  stop: Option.Option<Unsupported> = Option.none(),
) =>
  new Account({
    sessionId: accountSession,
    sessionOpen: true,
    base,
    finalTree: Option.isSome(stop) ? Option.none() : Option.some(treeOf("2")),
    selfCheck: Option.isSome(stop)
      ? SelfCheckResults.NotRun
      : SelfCheckResults.Passed,
    mismatches: [],
    complete: Option.isNone(stop),
    blindSpots: accountBlindSpots,
    rows,
    stop,
    paths: pathHistories(rows),
  })

/** The event at position 40, of op 4. */
const atForty = new AtEvent({
  position: LogPosition.make(40),
  opId: Option.some(op(4)),
})

/** A stop for `reason` at position 40, op 4, or at the self-check. */
export const stopFor = (reason: UnsupportedReason, atCheck = false) =>
  new Unsupported({
    reason,
    where: atCheck ? new AtSelfCheck() : atForty,
    detail: `detail of ${reason}`,
  })

/** Every unsupported reason. */
export const everyReason: ReadonlyArray<UnsupportedReason> =
  Record.values(UnsupportedReasons)
