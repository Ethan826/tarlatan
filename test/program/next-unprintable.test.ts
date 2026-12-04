// `next`'s overrule argument with finding ids outside A-Z a-z 0-9 . _ -
// (dogfood-14 review 4 F1, review 5 F1 and F2, the owner's rulings R7 and
// R8), over a real repository: one review records `F1` with a line feed,
// the literal `F1\u{a}` (the text the first prints as), `F"2"`, which a
// shell reads as `F2`, one holding a lone surrogate and one holding
// U+FFFD, which UTF-8 output writes alike, and a plain `F2`. The text shows
// the first five escaped and marked, and offers none of them as an
// argument; each argument it does offer goes through a shell, the CLI's
// real parser and then `overrule`, and selects only `F2`. A `next` that
// offered `F"2"` because it prints as it is would hand the parser `F2`
// through the shell, which this review also recorded, and overrule the
// wrong finding. `status` keeps every id exactly. The characters are
// written as escapes, so this file is ASCII.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { Intended } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  OverruleFinding,
  parseArguments,
} from "../../src/facade/cli-arguments.ts"
import { renderNext } from "../../src/format/next.ts"
import { unprintableMark } from "../../src/format/next-findings.ts"
import { next } from "../../src/program/next.ts"
import { overrule } from "../../src/program/rulings.ts"
import { status } from "../../src/program/status.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { afterImplement, eventsWhere, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { shellArguments } from "./shell-arguments.ts"

/** A finding id holding a line feed. */
const brokenId = "F1\n"

/**
 * The literal text `brokenId` prints as: a backslash, `u` and the code point in
 * braces.
 */
const escapedLookalikeId = "F1\\u{a}"

/** A finding id holding shell quotes, which a shell reads as `plainId`. */
const quotedId = 'F"2"'

/**
 * A finding id holding a lone surrogate, which UTF-8 output writes as U+FFFD.
 */
const surrogateId = "F\u{d800}"

/** A finding id holding U+FFFD itself. */
const replacementId = "F\u{fffd}"

/** The one id made of A-Z a-z 0-9 . _ -. */
const plainId = "F2"

/** Every id the review records, in its order. */
const findingIds = [
  brokenId,
  escapedLookalikeId,
  quotedId,
  surrogateId,
  replacementId,
  plainId,
]

/** A review whose findings block records the ids, in that order. */
const findingsReview = codexReview(
  "Six problems.\n\n```json\n" +
    JSON.stringify(
      Arr.map(findingIds, (id) => ({
        id,
        severity: "minor",
        summary: "About one id.",
      })),
    ) +
    "\n```\n",
)

/** What starts an `overrule` line of the text. */
const overruleWord = "overrule "

/**
 * The `overrule` arguments `text` offers: the word of each `overrule` line that
 * is not the unprintable mark.
 */
const offeredArguments = (text: string): ReadonlyArray<string> =>
  Arr.map(
    Arr.filter(
      Str.split(text, "\n"),
      (line) =>
        Str.startsWith(overruleWord)(line) &&
        !Str.includes(unprintableMark)(line),
    ),
    (line) => line.slice(overruleWord.length, line.lastIndexOf(": ")),
  )

/**
 * `overrule <words> --note <note>` through the CLI's parser, as the owner's
 * shell hands it the words.
 */
const parsedOverrule = (words: ReadonlyArray<string>) =>
  Effect.flatMap(
    Effect.fromResult(
      parseArguments([
        "--config",
        "/etc/tarlatan.json",
        "overrule",
        ...words,
        "--note",
        "Not a defect.",
      ]),
    ),
    (invocation) =>
      Effect.fromOption(
        Option.liftPredicate(invocation.command, Schema.is(OverruleFinding)),
      ),
  )

const onlyPlainIdOffered = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, findingsReview)
    const reviews = Arr.filter(
      yield* eventsWhere(harness, Schema.is(Intended)),
      (intent) => intent.step.role === Roles.Reviewer,
    )
    const reviewOp = (yield* Effect.fromOption(Arr.last(reviews))).opId
    const text = renderNext(
      yield* next({
        status: harness.status,
        stateDir: harness.dir,
        present: regularFilePresent,
      }),
    )
    const lines = Str.split(text, "\n")
    expect(lines).toContain(
      `finding ${reviewOp}:F1\\u{a} minor open ${unprintableMark}`,
    )
    expect(lines).toContain(
      `finding ${reviewOp}:F1\\\\u{a} minor open ${unprintableMark}`,
    )
    expect(lines).toContain(
      `finding ${reviewOp}:F"2" minor open ${unprintableMark}`,
    )
    expect(lines).toContain(
      `finding ${reviewOp}:F\\u{d800} minor open ${unprintableMark}`,
    )
    expect(lines).toContain(
      `finding ${reviewOp}:${replacementId} minor open ${unprintableMark}`,
    )
    expect(lines).toContain(`finding ${reviewOp}:F2 minor open`)
    const offered = offeredArguments(text)
    expect(offered).toEqual([`${reviewOp}:F2`])
    const commands = yield* Effect.forEach(offered, (word) =>
      parsedOverrule(shellArguments(word)),
    )
    expect(
      Arr.map(commands, (command) => [command.reviewOpId, command.findingId]),
    ).toEqual([[Option.some(reviewOp), plainId]])
    yield* Effect.forEach(commands, (command) =>
      overrule(harness.context, {
        findingId: command.findingId,
        note: command.note,
        reviewOpId: command.reviewOpId,
      }),
    )
    const shown = (yield* status(harness.status)).awaitedFindings
    expect(Arr.map(shown, (finding) => finding.qualifiedId)).toEqual(
      Arr.map(findingIds, (id) => `${reviewOp}:${id}`),
    )
    expect(Arr.map(shown, (finding) => finding.overruled)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
    ])
  })

describe("next with finding ids outside the copyable alphabet", () => {
  it.effect(
    "offers only the plain id as an overrule argument, and the shell and " +
      "parser select only it",
    () => withHarness({ repository: true }, onlyPlainIdOffered),
    repositoryHarnessMillis,
  )
})
