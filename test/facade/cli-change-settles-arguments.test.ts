// `tl change ... --settles <opId>:<findingId>... --evidence <text>`
// (dogfood-56 ruling 6, fact 3): `--settles` repeats, in any place among
// the flags, its values kept in the order given with the one `--evidence`;
// a change with neither parses as before. These are usage errors:
// `--settles` without `--evidence`, `--evidence` without `--settles`, a
// bare id, a malformed id, an id with an empty finding part, one id given
// twice, empty evidence, a second `--evidence`, and `--settles` with no
// value. Counterexample: a bare id taken as the awaited review's finding.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { parseArguments, RecordChange } from "../../src/facade/cli-arguments.ts"

const config = ["--config", "/nonexistent/tarlatan.json"]

/** The command `words` parse to, or the usage error's message. */
const parsed = (...words: ReadonlyArray<string>) =>
  Result.match(parseArguments([...config, "change", ...words]), {
    onFailure: (error) => Result.fail(error.message),
    onSuccess: (run) => Result.succeed(run.command),
  })

/** The usage error's message for `words`; none when they parse. */
const refused = (...words: ReadonlyArray<string>) =>
  Result.match(parsed(...words), {
    onFailure: (message) => Option.some(message),
    onSuccess: () => Option.none(),
  })

const base = ["--by", "coordinator", "--note", "Named Ada."]

describe("tl change --settles arguments", () => {
  it("reads every --settles in order, with the one --evidence", () => {
    expect(
      parsed(
        "--settles",
        "op-2:F2",
        ...base,
        "--settles",
        "op-2:R1:F1",
        "--evidence",
        "  The greeting names Ada.",
      ),
    ).toEqual(
      Result.succeed(
        new RecordChange({
          by: ChangeAuthors.Coordinator,
          note: "Named Ada.",
          settles: [
            { reviewOpId: OpId.make("op-2"), findingId: "F2" },
            { reviewOpId: OpId.make("op-2"), findingId: "R1:F1" },
          ],
          evidence: Option.some("  The greeting names Ada."),
        }),
      ),
    )
  })

  it("reads a change with neither flag as before", () => {
    expect(parsed(...base)).toEqual(
      Result.succeed(
        new RecordChange({ by: ChangeAuthors.Coordinator, note: "Named Ada." }),
      ),
    )
  })

  it("refuses each malformed form as a usage error", () => {
    const evidence = ["--evidence", "Fixed."]
    const cases: ReadonlyArray<ReadonlyArray<string>> = [
      [...base, "--settles", "op-2:F1"],
      [...base, ...evidence],
      [...base, "--settles", "F1", ...evidence],
      [...base, "--settles", "not an op:F1", ...evidence],
      [...base, "--settles", "op-2:", ...evidence],
      [...base, "--settles", "op-2:F1", "--settles", "op-2:F1", ...evidence],
      [...base, "--settles", "op-2:F1", "--evidence", ""],
      [...base, "--settles", "op-2:F1", ...evidence, ...evidence],
      [...base, ...evidence, "--settles"],
      [...base, "--settles", "--evidence", "Fixed."],
    ]
    cases.forEach((words) => {
      expect(Option.isSome(refused(...words)), words.join(" ")).toBe(true)
    })
  })
})
