// What justified each step, through the CLI (dogfood-40b2 rulings 1 to 3;
// task review F6; new behavior), over the real repository and state
// directory of account-justify-cli-cases.ts: after a stopped review the
// account attributes each finding its handoff reported to the correction
// that answered it, by qualified id and with the paths that name it; each
// of two corrections is paired with the copy of its own digest, one under
// a legacy name; the overruled finding of the second shows its ruling in
// Markdown and in JSON; both exit 0. Without the second copy the account
// is incomplete and exits 3, naming the missing digest. Counterexamples: a
// renderer that attributes nothing; a status that omits the ruling; text
// checked and JSON not; a copy taken by its name.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Account } from "../../src/domain/account.ts"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { digestOf } from "../program/account-copy-fixtures.ts"
import { handoffName } from "../program/account-justify-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import {
  type AccountState,
  accountCli,
  logged,
  withAccountState,
} from "./account-cli-fixtures.ts"
import {
  expectedIn,
  firstCopy,
  firstName,
  handoff,
  linesOf,
  ruling,
  secondCopy,
  secondName,
  sessionOver,
  treesIn,
  written,
} from "./account-justify-cli-cases.ts"

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

const attributesEach = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* treesIn(state.repo)
    yield* written(state, {
      [handoffName(2)]: handoff,
      [firstName]: firstCopy,
      [secondName]: secondCopy,
    })
    yield* logged(state, sessionOver(state, made))
    const json = yield* accountCli(state, "--json")
    const markdown = yield* accountCli(state)
    const streams = [json.status, json.err, markdown.status, markdown.err]
    expect(streams).toEqual([0, "", 0, ""])
    const account = yield* decodedJson(json.out)
    expect(account.justifications.slice(2)).toEqual(expectedIn(state.stateDir))
    expect(json.out).toContain(ruling)
    for (const line of yield* linesOf(state.repo, made))
      expect(markdown.out).toContain(line)
  })

const missesTheSecondCopy = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* treesIn(state.repo)
    yield* written(state, { [handoffName(2)]: handoff, [firstName]: firstCopy })
    yield* logged(state, sessionOver(state, made))
    const run = yield* accountCli(state)
    expect([run.status, run.err]).toEqual([incompleteAccountStatus, ""])
    expect(run.out).toContain("- Complete: no")
    expect(run.out).toContain(
      "- row 4, correction 2: findings copy missing; no file holds digest " +
        digestOf(secondCopy),
    )
  })

describe("tl account's justification through the CLI", () => {
  it.live(
    "attributes each finding, pairs each copy, shows the ruling",
    () => withAccountState(attributesEach),
    endToEndMillis,
  )

  it.live(
    "is incomplete without a correction's copy, and exits 3",
    () => withAccountState(missesTheSecondCopy),
    endToEndMillis,
  )
})
