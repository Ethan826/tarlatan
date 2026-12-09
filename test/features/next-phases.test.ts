// Dogfood-28 ruling 1: a line's verdict in its command's order, the first
// step that refuses deciding with its own reasons alone (`inCommandOrder`);
// the Codex reviewer's pin step (rulings 2 and 3); and its home and login as
// `codexReviewer.prepare` and `requireLogin` judge them, a directory the
// command would create presumed, unlike status's judgment, which refuses an
// absent directory. Counterexamples: a step's reasons appended to the
// rules'; a step after the rules judged where the rules refuse; status's
// home judgment.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  CodexEntryFound,
  CodexHomeReading,
} from "../../src/domain/codex-home.ts"
import { HomeAbsent } from "../../src/domain/git-home.ts"
import {
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
} from "../../src/domain/next.ts"
import {
  judgeCodexHome,
  nothingCreated,
} from "../../src/features/codex-home.ts"
import {
  inCommandOrder,
  noSteps,
  reviewerHomeRefusals,
  reviewerPinRefusals,
} from "../../src/features/next-phases.ts"
import { good, usable } from "./codex-home-fixtures.ts"

/** The fields of a Codex home reading. */
type ReadingFields = ConstructorParameters<typeof CodexHomeReading>[0]

/** The Codex home's path in these readings. */
const root = "/state/codex-home"

/** A mode wider than 0700, which the Codex home's judgment refuses. */
const widerMode = 0o755

/** A reading over {@link good} with `changes` made. */
const reading = (changes: Partial<ReadingFields>) =>
  new CodexHomeReading({ ...good, ...changes })

const rulesRefused = new NextRefused({ refusals: ["WorktreeCheckFailed"] })

describe("a line in its command's order", () => {
  it("shows a step before the rules alone, whatever the rules say", () => {
    const steps = {
      before: ["CodexPinUnverified"],
      after: () => ["CodexLoginMissing"],
    }
    const pin = new NextRefused({ refusals: ["CodexPinUnverified"] })
    expect(inCommandOrder(rulesRefused, steps)).toEqual(pin)
    expect(inCommandOrder(new NextAllowed(), steps)).toEqual(pin)
  })
  it("shows the rules' refusal alone, the step after unjudged", () => {
    const steps = { before: [], after: () => ["CodexLoginMissing"] }
    expect(inCommandOrder(rulesRefused, steps)).toEqual(rulesRefused)
  })
  it("shows a step after the rules alone once they allow", () => {
    const steps = { before: [], after: () => ["CodexHomeRefused"] }
    expect(inCommandOrder(new NextAllowedWithWaive(), steps)).toEqual(
      new NextRefused({ refusals: ["CodexHomeRefused"] }),
    )
  })
  it("keeps the rules' verdict when no step refuses", () => {
    expect(inCommandOrder(new NextAllowedWithWaive(), noSteps)).toEqual(
      new NextAllowedWithWaive(),
    )
    expect(inCommandOrder(rulesRefused, noSteps)).toEqual(rulesRefused)
  })
})

describe("the Codex reviewer's pin", () => {
  it("passes the verified pin and refuses another or none", () => {
    const verified = { [Clients.Codex]: "codex-cli 0.170.0" }
    const other = { [Clients.Codex]: "codex-cli 0.171.0" }
    const models = { [Clients.Codex]: "gpt-6.2-sol" }
    const none = { acceptedPins: [], models }
    expect(reviewerPinRefusals({ ...none, pins: verified })).toEqual([])
    expect(reviewerPinRefusals({ ...none, pins: other })).toEqual([
      "CodexPinUnverified",
    ])
    expect(reviewerPinRefusals({ ...none, pins: {} })).toEqual([
      "CodexPinUnverified",
    ])
  })
})

describe("the Codex reviewer's home and login", () => {
  it("passes a usable home with its login", () => {
    expect(reviewerHomeRefusals(root, reading({}))).toEqual([])
  })
  it("presumes a directory the command would create", () => {
    const absentHome = reading({ home: new HomeAbsent() })
    expect(reviewerHomeRefusals(root, absentHome)).toEqual([])
    const statusJudged = judgeCodexHome(root, absentHome, nothingCreated)
    expect(Result.isFailure(statusJudged)).toBe(true)
  })
  it("refuses a missing login, a missing root included", () => {
    const noLogin = reading({ login: new HomeAbsent() })
    expect(reviewerHomeRefusals(root, noLogin)).toEqual(["CodexLoginMissing"])
    const noRoot = reading({
      root: new HomeAbsent(),
      home: new HomeAbsent(),
      codex: new HomeAbsent(),
      login: new HomeAbsent(),
    })
    expect(reviewerHomeRefusals(root, noRoot)).toEqual(["CodexLoginMissing"])
  })
  it("refuses an unsafe existing entry before the login", () => {
    const widened = reading({
      root: new CodexEntryFound({ ...usable, mode: widerMode }),
      login: new HomeAbsent(),
    })
    expect(reviewerHomeRefusals(root, widened)).toEqual(["CodexHomeRefused"])
  })
})
