// An awaiting settlement's reason in the output (dogfood-57 ruling 2, fact
// 4): for each reason, the text and the JSON of `next`, the JSON of
// `status` (the ledger's entry, and the state of each settlement in
// `state.session.settlements`), and both places where `tl account` prints
// the state, the
// ledger's line and the finding's justification line, as Markdown and as
// JSON, give the reason with its review; the text names the review for the
// first three. With no review after the change, the text is the one
// dogfood-56 printed and no JSON has the key. Counterexamples: the reason
// left out of one output; one reason for all; a key added with no reason.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { loggedChange } from "../features/line-changes.ts"
import {
  correctionOn,
  crashed,
  reviewEnding,
  reviewOn,
  settling,
  trees,
} from "../features/settlement-cases.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  findingLines,
  justifiedStatesIn,
  ledgerAwaitingIn,
  outputsOf,
  sessionStatesIn,
} from "./settlement-reason-run.ts"

const { b, d } = trees

/** One case: its log, the reason's JSON, and the words after the state. */
interface ReasonCase {
  readonly name: string
  readonly events: ReadonlyArray<ProjectEvent>
  readonly reason: Option.Option<{ _tag: string; reviewOpId: string }>
  readonly words: string
}

/** Review 3 covers change 1 on B. */
const covered = [...settling, ...reviewOn(3, 2, b)]

/** The awaiting words of the ledger, as dogfood-56 printed them. */
const awaits = "; settlement by change op-c1 awaits a review"

/** The awaiting words of the justification, as dogfood-56 printed them. */
const awaiting = "change op-c1 (awaiting a review"

/** The reason of `tag` about review op-3, as JSON. */
const about = (tag: string) => Option.some({ _tag: tag, reviewOpId: "op-3" })

const cases: ReadonlyArray<ReasonCase> = [
  {
    name: "no review after the change",
    events: settling,
    reason: Option.none(),
    words: "",
  },
  {
    name: "another tree",
    events: [...covered, ...loggedChange(2, b, d)],
    reason: about("ReviewGivenOtherTree"),
    words: ": review op-3 was given a different tree from the current one",
  },
  {
    name: "no tree kept at the end",
    events: [...settling, ...reviewEnding(3, 2, b, Option.none())],
    reason: about("ReviewEndNotKept"),
    words: ": tarlatan did not keep the tree at the end of review op-3",
  },
  {
    name: "an end tree that is not the tree given",
    events: [...settling, ...reviewEnding(3, 2, b, Option.some(d))],
    reason: about("ReviewEndMoved"),
    words: ": the tree at the end of review op-3 is not the tree it was given",
  },
  {
    name: "a correction that ended unusable",
    events: [...covered, ...correctionOn(4, 3, b, crashed)],
    reason: about("WorktreeUntrusted"),
    words:
      ": an implementation or correction is running, was interrupted or " +
      "ended unusable, or a restore is pending",
  },
]

/** The awaiting settlement's JSON with `reason`, or with no reason key. */
const ledgerJson = (reason: ReasonCase["reason"]) =>
  Option.some({
    changeOpId: "op-c1",
    by: "owner",
    evidence: "The change fixes it.",
    ...Option.match(reason, {
      onNone: () => ({}),
      onSome: (notCounted) => ({ notCounted }),
    }),
  })

/** The awaiting state's JSON with `reason`, or with no reason key. */
const stateJson = (reason: ReasonCase["reason"]) => ({
  _tag: "SettlementAwaiting",
  ...Option.match(reason, {
    onNone: () => ({}),
    onSome: (notCounted) => ({ notCounted }),
  }),
})

/** Checks every output of `shown`'s log. */
const showsReason = (shown: ReasonCase) =>
  withHarness({}, (harness) =>
    Effect.gen(function* () {
      const outputs = yield* outputsOf(harness, shown.events)
      const ledgerEnd = `${awaits}${shown.words}`
      expect(
        findingLines(outputs.nextText).filter((line) =>
          line.startsWith("finding "),
        ),
      ).toEqual([expect.stringMatching(endsWith(ledgerEnd))])
      expect(yield* ledgerAwaitingIn(outputs.nextJson)).toEqual(
        ledgerJson(shown.reason),
      )
      expect(yield* ledgerAwaitingIn(outputs.statusJson)).toEqual(
        ledgerJson(shown.reason),
      )
      expect(yield* sessionStatesIn(outputs.statusJson)).toEqual([
        stateJson(shown.reason),
      ])
      expect(yield* ledgerAwaitingIn(outputs.accountJson)).toEqual(
        ledgerJson(shown.reason),
      )
      expect(yield* justifiedStatesIn(outputs.accountJson)).toEqual([
        stateJson(shown.reason),
      ])
      expect(findingLines(outputs.accountText)).toEqual([
        expect.stringContaining(`${awaiting}${shown.words})`),
        expect.stringMatching(endsWith(ledgerEnd)),
      ])
    }),
  )

/** A pattern that matches a line ending with `text`, taken literally. */
const endsWith = (text: string) =>
  new RegExp(`${text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`)

describe("an awaiting settlement's reason in the output (fact 4)", () => {
  for (const shown of cases)
    it.effect(shown.name, () => showsReason(shown), repositoryHarnessMillis)
})
