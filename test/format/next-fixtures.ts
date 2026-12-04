import { Array as Arr, Option, String as Str } from "effect"
import { OpId, TrancheId } from "../../src/domain/ids.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextSummary,
} from "../../src/domain/next.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Overrule, SessionId } from "../../src/domain/session.ts"

export const escape = "\u{1b}"

export const lineSeparator = "\u{2028}"

export const rightToLeftOverride = "\u{202e}"

export const loneSurrogate = "\u{d800}"

export const replacementCharacter = "\u{fffd}"

export const reviewOp = OpId.make("op-4")

export const brokenId = "F1\ninjected: allowed"

export const lookalikeId = "F1?injected: allowed"

export const escapeLookalikeId = "F1\\u{a}injected: allowed"

export const quotedId = 'F"2"'

export const surrogateId = `F${loneSurrogate}`

export const replacementId = `F${replacementCharacter}`

export const plainId = "F2"

export const severity = `${escape}[31mmajor${escape}[0m`

export const handoff =
  `/state/hand${lineSeparator}off` + `${rightToLeftOverride}\\x.md`

/** Every finding id of the review, in the order recorded. */
export const findingIds = [
  brokenId,
  lookalikeId,
  escapeLookalikeId,
  quotedId,
  surrogateId,
  replacementId,
  plainId,
]

/** `overrule` of finding `findingId` of the review, judged allowed. */
export const overruleLine = (findingId: string) =>
  new JudgedCommand({
    command: new Overrule({ findingId, reviewOpId: Option.some(reviewOp) }),
    verdict: new NextAllowed(),
  })

export const summary = new NextSummary({
  state: "AwaitingHandoff",
  session: Option.some({
    sessionId: SessionId.make("s-1"),
    tranche: TrancheId.make("t-1"),
  }),
  lastAttempt: Option.some({
    role: Roles.Reviewer,
    opId: reviewOp,
    outcome: new Success(),
    usable: true,
  }),
  rounds: Option.some({ used: 0, limit: 2, remaining: 2 }),
  awaitedReview: Option.some({
    opId: reviewOp,
    findings: Arr.map(findingIds, (id) => ({
      qualifiedId: `${reviewOp}:${id}`,
      severity: id === brokenId ? severity : "minor",
      overruled: false,
    })),
  }),
  handoff: Option.some(handoff),
  findingsDraft: Option.none(),
  lines: Arr.map(findingIds, overruleLine),
})

/** Whether `text` holds none of the characters the renderer must escape. */
export const holdsNoUnsafe = (text: string) =>
  !Arr.some(
    [escape, lineSeparator, rightToLeftOverride, "\r", loneSurrogate],
    (character) => Str.includes(character)(text),
  )
