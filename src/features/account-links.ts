// The rows `tl account`'s walk makes (dogfood-40b1 ruling 2), apart from
// the walk's steps: a link of each kind, with no paths until Program has
// read them, and the exclude-rules row.
import { Array as Arr, Option } from "effect"
import {
  AccountRowKinds,
  type AccountRowKind,
} from "../domain/account-vocabularies.ts"
import { AccountLink, ExcludeRulesChanged } from "../domain/account.ts"
import type { LogPosition } from "../domain/events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { type Role, Roles, type Step } from "../domain/roles.ts"
import type { Sha256 } from "../domain/session.ts"

/** The row kind of an attempt by its role (ruling 2). */
const attemptKinds: Readonly<Record<Role, AccountRowKind>> = {
  [Roles.Implementer]: AccountRowKinds.Implementer,
  [Roles.Corrector]: AccountRowKinds.Correction,
  [Roles.Reviewer]: AccountRowKinds.Review,
}

/**
 * The link of attempt `opId` from its kept start `start` to `tree`, of its
 * role's kind, with its round when it is a correction.
 */
export const attemptLink =
  (position: LogPosition, opId: OpId, step: Step, start: Revision) =>
  (tree: Revision): AccountLink =>
    new AccountLink({
      kind: attemptKinds[step.role],
      position,
      opId: Option.some(opId),
      round:
        step.role === Roles.Corrector ? Option.some(step.round) : Option.none(),
      fromTree: start,
      toTree: tree,
      transitions: Arr.empty(),
    })

/**
 * A link of `kind` made by the event at `position`, for operation `opId`
 * when it has one, from `from` to `tree`.
 */
export const plainLink =
  (
    kind: AccountRowKind,
    position: LogPosition,
    opId: Option.Option<OpId>,
    from: Revision,
  ) =>
  (tree: Revision): AccountLink =>
    new AccountLink({
      kind,
      position,
      opId,
      round: Option.none(),
      fromTree: from,
      toTree: tree,
      transitions: Arr.empty(),
    })

/** The exclude-rules row of the tree kept at `position`. */
export const excludeRow = (
  position: LogPosition,
  fromDigest: Sha256,
  toDigest: Sha256,
): ExcludeRulesChanged =>
  new ExcludeRulesChanged({
    kind: AccountRowKinds.ExcludeRules,
    position,
    fromDigest,
    toDigest,
  })
