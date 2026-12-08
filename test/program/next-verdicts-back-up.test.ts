// Every verdict `next` reports is the command's own, phases included
// (dogfood-27 owner ruling R9, superseding dogfood-14's ruling 2), with a
// back-up target whose tree was or was not kept, and with a held back-up.
// Split from next-verdicts.test.ts; its full header is in
// next-verdicts-holds.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Finished, Intended } from "../../src/domain/events.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  BackUpToAttempt,
  BackUpToOpen,
} from "../../src/domain/session-commands.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { statusObserved } from "../../src/program/status.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, opened, tranche } from "./session-steps.ts"
import { verdictsAreAllowed } from "./next-verdicts-fixtures.ts"
import { verdictOf, refusalsOf, backUpTo } from "./next-verdicts-steps.ts"

/**
 * A finished implementation appended by hand, whose end tree was never
 * kept: its back-up line is refused with `NoKeptTree`, and the open's,
 * whose tree was kept, is not.
 */
const targetWithoutKeptTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = OpId.make("op-old")
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role: Roles.Implementer, round: 0 },
        baseRevision: harness.base,
        grantId: GrantId.make("g-old"),
        client: Clients.Claude,
        waiverId: Option.none(),
      }),
      new Finished({ opId, outcome: new Success(), endedAt: 1 }),
    ])
    expect(
      (yield* statusObserved(harness.status)).report.noKeptBackUpTree,
    ).toEqual([new BackUpToAttempt({ opId })])
    yield* verdictsAreAllowed(harness, harness.status)
    const toAttempt = yield* verdictOf(
      harness,
      harness.status,
      backUpTo(Option.some(opId)),
    )
    const toOpen = yield* verdictOf(
      harness,
      harness.status,
      backUpTo(Option.none()),
    )
    expect(Option.map(toAttempt, refusalsOf)).toEqual(
      Option.some(expect.arrayContaining(["NoKeptTree"])),
    )
    expect(Option.isSome(toOpen)).toBe(true)
    expect(
      Option.exists(toOpen, (verdict) =>
        refusalsOf(verdict).includes("NoKeptTree"),
      ),
    ).toBe(false)
  })

const heldBackUp = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    yield* verdictsAreAllowed(harness, harness.status)
  })

describe("next's verdicts are the command's, phases included", () => {
  it.effect("with a back-up target whose tree was not kept", () =>
    withHarness({}, targetWithoutKeptTree),
  )
  it.effect("with a held back-up", () => withHarness({}, heldBackUp))
})
