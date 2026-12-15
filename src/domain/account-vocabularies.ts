// The closed vocabularies of `tl account` (dogfood-40b1 rulings 2, 3 and
// 8): the kinds of row the walk prints, the reasons it stops, how one path
// changed in one row, and the self-check's result. Each is defined once
// here and registered with the closed-name lint, so no other module spells
// the values; the words the Markdown prints are Format's.
import { Record, Schema } from "effect"

/**
 * The kinds of row a supported chain gives (ruling 2): the base to the
 * tree kept at open, an implement, correction or review attempt's start to
 * its end, a logged change, a gap between one link's end and the next
 * link's start, and a change in the exclude rules between two kept trees.
 */
export const AccountRowKinds = {
  PresentAtOpen: "row-present-at-open",
  Implementer: "row-implementer",
  Correction: "row-correction",
  Review: "row-changed-during-review",
  Change: "row-logged-change",
  Unlogged: "row-between-steps-unlogged",
  ExcludeRules: "row-exclude-rules-changed",
} as const

/** A row's kind; see {@link AccountRowKinds}. */
export const AccountRowKind = Schema.Literals(Record.values(AccountRowKinds))
/** A row's kind; see {@link AccountRowKinds}. */
export type AccountRowKind = typeof AccountRowKind.Type

/**
 * Why the walk stopped (ruling 3), one reason per unsupported event or
 * state, never folded into another: a retry or back-up request or result,
 * a step the owner ended, an attempt still running, a tree the log never
 * kept (at open, at an attempt's start or end, at a change), a kept tree
 * or a finish of an attempt with no intent, a change recorded from a tree
 * that is not the chain's, a tree git does not have, a git read that
 * failed or did not decode, a path that is not UTF-8, a gitlink that
 * changed, and a change's tree kept with no `ChangeRecorded` of its
 * operation after it (dogfood-40b2, re-gate mxmniwkq-g2b3o1 F1).
 */
export const UnsupportedReasons = {
  RetryRequested: "unsupported-retry-request",
  RetryResult: "unsupported-retry-result",
  BackUpRequested: "unsupported-back-up-request",
  BackUpResult: "unsupported-back-up-result",
  EndedByOwner: "unsupported-step-ended-by-owner",
  AttemptRunning: "unsupported-attempt-running",
  OpenNotKept: "unsupported-open-tree-not-kept",
  StartNotKept: "unsupported-start-tree-not-kept",
  EndNotKept: "unsupported-end-tree-not-kept",
  ChangeNotKept: "unsupported-change-tree-not-kept",
  AttemptUnknown: "unsupported-attempt-unknown",
  ChangeFromAnotherTree: "unsupported-change-from-another-tree",
  TreeMissing: "unsupported-tree-missing",
  ReadFailed: "unsupported-git-read-failed",
  ReadUndecodable: "unsupported-git-read-undecodable",
  PathNotUtf8: "unsupported-path-not-utf8",
  GitlinkChanged: "unsupported-gitlink-changed",
  ChangeSnapshotUnmatched: "unsupported-change-snapshot-unmatched",
} as const

/** Why the walk stopped; see {@link UnsupportedReasons}. */
export const UnsupportedReason = Schema.Literals(
  Record.values(UnsupportedReasons),
)
/** Why the walk stopped; see {@link UnsupportedReasons}. */
export type UnsupportedReason = typeof UnsupportedReason.Type

/**
 * How one path changed in one row, as `git diff-tree -M` reports it
 * (ruling 4): added, deleted, its contents changed (with or without its
 * mode), only its mode changed, its type changed, or renamed (with or
 * without an edit, which the two ids show). git's letters stay in the
 * Format decoder.
 */
export const TransitionKinds = {
  Added: "path-added",
  Deleted: "path-deleted",
  Modified: "path-modified",
  ModeOnly: "path-mode-only",
  TypeChanged: "path-type-changed",
  Renamed: "path-renamed",
} as const

/** How one path changed; see {@link TransitionKinds}. */
export const TransitionKind = Schema.Literals(Record.values(TransitionKinds))
/** How one path changed; see {@link TransitionKinds}. */
export type TransitionKind = typeof TransitionKind.Type

/**
 * The self-check's result (ruling 2): the rows compose to the base-to-final
 * diff, they do not, or it was not run because the walk stopped.
 */
export const SelfCheckResults = {
  Passed: "self-check-passed",
  Failed: "self-check-failed",
  NotRun: "self-check-not-run",
} as const

/** The self-check's result; see {@link SelfCheckResults}. */
export const SelfCheckResult = Schema.Literals(Record.values(SelfCheckResults))
/** The self-check's result; see {@link SelfCheckResults}. */
export type SelfCheckResult = typeof SelfCheckResult.Type
