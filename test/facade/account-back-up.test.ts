import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  AccountRowKinds,
  SelfCheckResults,
} from "../../src/domain/account-vocabularies.ts"
import { LandingCompared } from "../../src/domain/account-landing.ts"
import { BackUpJustified } from "../../src/domain/account-justification.ts"
import {
  BackedUp,
  BackUpRequested,
  BackUpToOpen,
} from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  accountSession,
  attempt,
  closed,
  emptyDigest,
  op,
} from "../features/account-fixtures.ts"
import { finding } from "../program/account-copy-fixtures.ts"
import { review } from "../program/account-justify-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { rowsOf, linkTreesOf } from "../program/account-trees.ts"
import { git } from "../runtime/git-repo.ts"
import { type AccountState, withAccountState } from "./account-cli-fixtures.ts"
import { throughCli, streamsOf, openedOver } from "./account-cli-runs.ts"
import { realTrees } from "./account-cli-trees.ts"
import { implementedOver } from "../program/account-trees.ts"

const note = "Reconsider op-3:F1"

const followed = (keepCount: boolean) => (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* realTrees(state.repo)
    const target = new BackUpToOpen()
    const request = new BackUpRequested({
      sessionId: accountSession,
      target,
      tree: made.open,
      excludeDigest: emptyDigest,
      keepCount,
      note,
    })
    const events = [
      ...implementedOver(openedOver(state), made),
      request,
      new BackedUp({ sessionId: accountSession, target }),
      ...attempt(2, Roles.Implementer, made.open, made.changed),
      ...review(3, made.changed, made.changed, [
        finding("F1", "major", "a.txt:3"),
      ]),
      closed(),
    ]
    const landed = Revision.make(
      yield* git(
        state.repo,
        "commit-tree",
        made.changed,
        "-p",
        state.base,
        "-m",
        "landing",
      ),
    )
    const run = yield* throughCli(state, events, "--to", landed)
    expect(streamsOf(run)).toEqual([0, "", 0, ""])
    expect(rowsOf(run.account)).toEqual([
      [AccountRowKinds.PresentAtOpen, 2, null],
      [AccountRowKinds.Implementer, 6, op(1)],
      [AccountRowKinds.BackUp, 8, null],
      [AccountRowKinds.Implementer, 12, op(2)],
    ])
    expect(linkTreesOf(run.account)).toEqual([
      [state.base, made.open],
      [made.open, made.implemented],
      [made.implemented, made.open],
      [made.open, made.changed],
    ])
    expect(run.account.rows[2]).toMatchObject({
      kind: AccountRowKinds.BackUp,
      position: 8,
      fromTree: made.implemented,
      toTree: made.open,
      backUp: { target, note, keepCount, requestedAt: 7 },
    })
    expect(run.account.justifications[2]).toEqual(new BackUpJustified({ note }))
    expect(run.account.namedFindings).toEqual([])
    expect(run.account.finalTree).toEqual(Option.some(made.changed))
    expect(run.account.selfCheck).toBe(SelfCheckResults.Passed)
    expect(run.account.landing).toEqual(
      Option.some(new LandingCompared({ revision: landed, paths: [] })),
    )
    expect(run.markdown.out).toContain("3. back-up, at 8")
    expect(run.markdown.out).toContain(`${made.implemented} to ${made.open}`)
    expect(run.markdown.out).toContain("requested at 7, target open")
    expect(run.markdown.out).toContain(`keepCount ${String(keepCount)}`)
    expect(run.markdown.out).toContain(`row 3, back-up: note: ${note}`)
    expect(run.markdown.out).not.toContain("names op-3:F1")
    expect(run.markdown.out).toContain("- Self-check: passed")
    expect(run.markdown.out).toContain(`- Commit: ${landed}`)
  })

describe("tl account follows a completed back-up", () => {
  for (const keepCount of [false, true]) {
    it.live(
      `accounts for back-up open with keepCount ${String(keepCount)}`,
      () => withAccountState(followed(keepCount)),
      endToEndMillis,
    )
  }
})
