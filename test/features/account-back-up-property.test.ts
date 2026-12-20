import { describe, expect, it } from "@effect/vitest"
import { Arbitrary, Option, Result, Schema } from "effect"
import {
  AccountRowKinds,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { AtEvent } from "../../src/domain/account.ts"
import {
  BackedUp,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  LogPosition,
  RulingAdded,
} from "../../src/domain/events.ts"
import { RulingId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  AwaitingHandoff,
  OpenNoAttempt,
} from "../../src/domain/session-state.ts"
import { selectSession } from "../../src/features/account-session.ts"
import { walkSession } from "../../src/features/account-walk.ts"
import {
  backUpAccepted,
  currentTreeOf,
} from "../../src/features/session-current-tree.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  accountSession,
  atOpen,
  attempt,
  emptyDigest,
  logOf,
  op,
  opened,
  treeOf,
} from "./account-fixtures.ts"

// 0 is the open, 1 and 2 the finished implementations the line holds, and
// 3 and 4 name ops the line never had, so the line refuses them.
const choices = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4 })),
  ),
  { minLength: 1, maxLength: 8 },
)

const prefix = [
  opened(),
  atOpen(treeOf("1")),
  ...attempt(1, Roles.Implementer, treeOf("1"), treeOf("2")),
  ...attempt(2, Roles.Implementer, treeOf("2"), treeOf("3")),
]

const targetOf = (choice: number) =>
  choice === 0
    ? new BackUpToOpen()
    : new BackUpToAttempt({ opId: op(choice <= 2 ? choice : choice + 6) })

const positionOf = (events: ReadonlyArray<ProjectEvent>) => {
  const state = foldSession(events).state
  if (Schema.is(AwaitingHandoff)(state)) return Option.some(state.opId)
  expect(Schema.is(OpenNoAttempt)(state)).toBe(true)
  return Option.none()
}

/** A request, a ruling the log allows while it holds, and its completion. */
const restoreOf = (index: number, choice: number) => {
  const target = targetOf(choice)
  // Equal-tree and changed-tree restores both exercise acceptance.
  const tree = index % 2 === 0 ? treeOf("3") : treeOf("4")
  const held = [
    new BackUpRequested({
      sessionId: accountSession,
      target,
      tree,
      excludeDigest: emptyDigest,
      keepCount: index % 2 === 0,
      note: "restore",
    }),
    new RulingAdded({
      sessionId: accountSession,
      rulingId: RulingId.make(`R${String(index + 1)}`),
      text: "restore ruling",
      supersedes: Option.none(),
    }),
  ]
  return {
    held,
    completion: new BackedUp({ sessionId: accountSession, target }),
  }
}

/**
 * The session fold's own decision on `completion` at its event: the shared
 * rule the fold's current tree applies, read on the line just before it.
 */
const foldAccepts = (
  before: ReadonlyArray<ProjectEvent>,
  completion: BackedUp,
): boolean =>
  Option.match(lineOf(before), {
    onNone: () => false,
    onSome: (line) => backUpAccepted(line, completion),
  })

describe("the account's back-ups agree with the session fold", () => {
  it.prop(
    "follows a completion exactly when the fold accepts it at its event",
    { choices },
    ({ choices }) => {
      let events: ReadonlyArray<ProjectEvent> = prefix
      for (const [index, choice] of choices.entries()) {
        const { held, completion } = restoreOf(index, choice)
        const before = [...events, ...held]
        const accepted = foldAccepts(before, completion)
        const treeBefore = currentTreeOf(foldSession(before).state)
        events = [...before, completion]
        const at = LogPosition.make(events.length)
        expect(accepted).toBe(choice <= 2)
        const position = positionOf(events)
        if (accepted) {
          expect(
            choice === 0
              ? Option.isNone(position)
              : Option.contains(position, op(choice)),
          ).toBe(true)
        } else {
          // A refused completion moves neither the line nor the tree.
          expect(currentTreeOf(foldSession(events).state)).toEqual(treeBefore)
        }
        const result = selectSession(logOf(events), Option.none(), "/log")
        expect(Result.isSuccess(result)).toBe(true)
        if (Result.isFailure(result)) return
        const walk = walkSession(result.success)
        const backUpAt = walk.rows.filter(
          (row) => row.kind === AccountRowKinds.BackUp && row.position === at,
        )
        expect(backUpAt.length).toBe(accepted ? 1 : 0)
        if (!accepted) {
          expect(walk.rows.every((row) => row.position < at)).toBe(true)
          expect(Option.map(walk.stop, (stop) => stop.reason)).toEqual(
            Option.some(UnsupportedReasons.BackUpResult),
          )
          expect(Option.map(walk.stop, (stop) => stop.where)).toEqual(
            Option.some(new AtEvent({ position: at, opId: Option.none() })),
          )
          expect(walk.finalTree).toEqual(Option.none())
          return
        }
        expect(walk.stop).toEqual(Option.none())
        expect(walk.finalTree).toEqual(currentTreeOf(foldSession(events).state))
      }
    },
  )
})
