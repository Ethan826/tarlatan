import {
  AccountRowKinds,
  UnsupportedReasons,
  type UnsupportedReason,
} from "../../src/domain/account-vocabularies.ts"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpUnverified,
} from "../../src/domain/events.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  backedUp,
  backUpRequested,
  retryRequested,
} from "../features/account-fixtures.ts"
import { at, type Trees } from "./account-trees.ts"
import type { Case } from "./account-unsupported-cases.ts"

/** Additional broken pairs, shared with the real-git CLI coverage. */
export const restoreCases = (
  done: ReadonlyArray<ProjectEvent>,
  made: Trees,
  rows: Case["rows"],
): ReadonlyArray<Case> => {
  const request = backUpRequested(1, made.open)
  const completion = backedUp(1)
  const incomplete = new BackUpIncomplete({
    sessionId: request.sessionId,
    target: request.target,
    paths: ["a.txt"],
    messages: ["failed"],
  })
  const unverified = new BackUpUnverified({
    sessionId: request.sessionId,
    target: request.target,
    reason: "failed",
  })
  const otherSession = new BackedUp({
    sessionId: SessionId.make("other"),
    target: request.target,
  })
  const cases: ReadonlyArray<
    readonly [string, ReadonlyArray<ProjectEvent>, UnsupportedReason]
  > = [
    ["incomplete", [request, incomplete], UnsupportedReasons.BackUpResult],
    ["unverified", [request, unverified], UnsupportedReasons.BackUpResult],
    [
      "failure then completion",
      [request, incomplete, completion],
      UnsupportedReasons.BackUpResult,
    ],
    ["second request", [request, request], UnsupportedReasons.BackUpRequested],
    ["other session", [request, otherSession], UnsupportedReasons.BackUpResult],
    ["other target", [request, backedUp(2)], UnsupportedReasons.BackUpResult],
    [
      "refused by line",
      [backUpRequested(9, made.open), backedUp(9)],
      UnsupportedReasons.BackUpResult,
    ],
    [
      "retry while held",
      [request, retryRequested(1, made.open)],
      UnsupportedReasons.RetryRequested,
    ],
  ]
  return [
    ...cases.map(([name, events, reason]) => ({
      name,
      events: [...done, ...events],
      rows,
      reason,
      where: at(8),
    })),
    {
      name: "pending at end",
      events: [...done, request],
      rows,
      reason: UnsupportedReasons.BackUpRequested,
      where: at(7),
    },
    {
      name: "duplicate completion",
      events: [...done, request, completion, completion],
      rows: [...rows, [AccountRowKinds.BackUp, 8, null]],
      reason: UnsupportedReasons.BackUpResult,
      where: at(9),
    },
  ]
}
