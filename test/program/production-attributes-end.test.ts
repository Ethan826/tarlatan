// An implementer that writes a refused attribute file, through the
// production composition (dogfood-22 owner ruling 6, correction finding
// 10): the implementation's end tree fails the attribute check, so it is
// never kept, the session's current tree is unknown, and `review` is
// refused with `CurrentTreeUnknown` alone from the log, before it stages
// anything or launches a client. The candidate's own attribute check,
// reached with a kept end, is production-attributes-candidate.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync } from "node:fs"
import { git } from "../runtime/git-repo.ts"
import { commitFile, markerScript } from "./git-hazard-fixtures.ts"
import { failureTag } from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withLayout } from "./production-harness-layout.ts"
import { recorded } from "./production-harness-ledger.ts"
import { reviewedAfterWriting } from "./production-attributes-fixtures.ts"

/** The refusal a failed run printed on stderr: its tag and its reasons. */
const PrintedRefusal = Schema.fromJsonString(
  Schema.Struct({ _tag: Schema.String, reasons: Schema.Array(Schema.Unknown) }),
)

const missingEndRefused = (content: string) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* commitFile(layout.owner)
      const marker = `${layout.root}/filter.marker`
      const filter = markerScript(`${layout.root}/filter.sh`, marker, "cat\n")
      yield* git(layout.owner, "config", "filter.mark.clean", filter)
      yield* git(layout.owner, "config", "filter.mark.smudge", filter)
      const run = yield* reviewedAfterWriting(layout, ".gitattributes", content)
      expect([run.status, failureTag(run)]).toEqual([1, "CommandRefused"])
      const printed = yield* Schema.decodeUnknownEffect(PrintedRefusal)(
        Arr.join(run.err, "\n"),
      )
      expect(printed.reasons).toMatchObject([{ _tag: "CurrentTreeUnknown" }])
      expect(recorded(layout, "codex-launches")).toBeUndefined()
      expect(existsSync(marker)).toBe(false)
    }),
  )

describe("an implementation whose end fails the attribute check", () => {
  it.effect(
    "leaves review refused with CurrentTreeUnknown alone",
    missingEndRefused("* text\n"),
    endToEndMillis,
  )
  it.effect(
    "leaves review refused with CurrentTreeUnknown alone, a filter unrun",
    missingEndRefused("* filter=mark\n"),
    endToEndMillis,
  )
})
