// `implement`'s and `correct`'s `--client` as a departure (Codex editing
// design, "Lifting the refusal"): the scheduled editor is the session's
// recorded implementer or corrector; a `--client` naming another client
// departs and needs a `--reason` that is a change note
// (`DepartureNeedsReason`, whose field is the schedule, scope absent); a
// reason with no departure is `NoDeparture`; the chosen editor is the flag's
// client, else the policy's. Both refusals keep an armed waiver.
// Counterexamples: `--client codex` refused outright; a Codex policy's
// editor departing when no flag is given.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { defaultPolicy } from "../../src/domain/client-policy.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Correct, Implement } from "../../src/domain/session.ts"
import {
  editingChoiceOf,
  editingRefusals,
} from "../../src/features/command-rules-gate.ts"
import {
  DepartureNeedsReason,
  keepsArmedWaiver,
  NoDeparture,
} from "../../src/features/command-refusals-gate.ts"
import { foldSession } from "../../src/features/session.ts"
import { openedUnder } from "./policy-fixtures.ts"

const { Claude, Codex } = Clients
const codexEditing = {
  ...defaultPolicy,
  implementer: Codex,
  corrector: Codex,
}
const claudeState = foldSession(openedUnder()).state
const codexState = foldSession(openedUnder(codexEditing)).state
const reason = Option.some("Claude is near its window's end")

/** The schedule a departure names for `client`: no scope for an editor. */
const scheduled = (client: typeof Claude | typeof Codex) =>
  new DepartureNeedsReason({
    scheduled: { client, scope: Option.none() },
  })

describe("an editing launch's --client departs from the policy", () => {
  it("needs a reason to depart, either way", () => {
    const codex = Option.some(Codex)
    expect(
      editingRefusals(new Implement({ client: codex }), claudeState),
    ).toEqual([scheduled(Claude)])
    const claude = Option.some(Claude)
    expect(
      editingRefusals(new Correct({ client: claude }), codexState),
    ).toEqual([scheduled(Codex)])
  })

  it("allows a departure with a reason, and none without a flag", () => {
    const codex = Option.some(Codex)
    expect(
      editingRefusals(new Implement({ client: codex, reason }), claudeState),
    ).toEqual([])
    expect(editingRefusals(new Implement(), codexState)).toEqual([])
    expect(editingRefusals(new Correct(), codexState)).toEqual([])
  })

  it("refuses a reason with no departure, and a reason no note", () => {
    const codex = Option.some(Codex)
    expect(
      editingRefusals(new Implement({ client: codex, reason }), codexState),
    ).toEqual([new NoDeparture()])
    expect(editingRefusals(new Correct({ reason }), claudeState)).toEqual([
      new NoDeparture(),
    ])
    const blank = Option.some("   ")
    expect(
      editingRefusals(
        new Implement({ client: codex, reason: blank }),
        claudeState,
      ),
    ).toEqual([scheduled(Claude)])
  })

  it("keeps an armed waiver for both refusals", () => {
    expect(keepsArmedWaiver(scheduled(Claude))).toBe(true)
    expect(keepsArmedWaiver(new NoDeparture())).toBe(true)
  })
})

describe("the editor a launch chooses", () => {
  it("is the flag's client, else the policy's", () => {
    expect(editingChoiceOf(new Implement(), codexState)).toEqual({
      scheduled: Codex,
      chosen: Codex,
    })
    expect(
      editingChoiceOf(
        new Correct({ client: Option.some(Codex), reason }),
        claudeState,
      ),
    ).toEqual({ scheduled: Claude, chosen: Codex })
  })
})
