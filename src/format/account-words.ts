// The words `tl account`'s Markdown prints for each value of its closed
// vocabularies (dogfood-40b1 rulings 2, 3 and 4; dogfood-40b2), apart from
// account.ts so the renderer stays short; account.ts re-exports them.
import { Match, Option, String as Str } from "effect"
import type { AccountLink } from "../domain/account.ts"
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
import { Roles } from "../domain/roles.ts"

/** The restore target, request position and keep-count decision. */
export const backUpText = (link: AccountLink): string =>
  Option.match(Option.fromUndefinedOr(link.backUp), {
    onNone: () => Str.empty,
    onSome: (backUp) =>
      Str.ReducerConcat.combineAll([
        `, requested at ${String(backUp.requestedAt)}, target `,
        Match.valueTags(backUp.target, {
          BackUpToOpen: () => "open",
          BackUpToAttempt: (target) => target.opId,
        }),
        `, keepCount ${String(backUp.keepCount)}`,
      ]),
  })

/** The words of each row kind (ruling 2); a correction adds its round. */
export const rowWords: Readonly<Record<AccountRowKind, string>> = {
  [AccountRowKinds.PresentAtOpen]: "present at open",
  [AccountRowKinds.Implementer]: Roles.Implementer,
  [AccountRowKinds.Correction]: "correction",
  [AccountRowKinds.Review]: "changed during review",
  [AccountRowKinds.Change]: "logged change",
  [AccountRowKinds.BackUp]: "back-up",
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
  [UnsupportedReasons.ChangeSnapshotUnmatched]:
    "change's tree kept with no change recorded",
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
