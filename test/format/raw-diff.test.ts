// The strict decoder for `git diff-tree -r -z --no-renames <current>
// <snapshot>`, the paths of a drift or a logged change (dogfood-22 ruling
// 7). Each record is a header `:<mode> <mode> <id> <id> <letter>` ending
// in a NUL, then its path ending in a NUL.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { decodeRawDiff, RawDiffUndecodable } from "../../src/format/raw-diff.ts"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"

const zero = "0".repeat(40)
const one = "1".repeat(40)
const two = "2".repeat(40)
const longOne = "a".repeat(64)
const longTwo = "b".repeat(64)

const record = (
  modes: string,
  ids: readonly [string, string],
  letter: string,
  path: string,
) => `:${modes} ${ids[0]} ${ids[1]} ${letter}\0${path}\0`

/** The paths of decoded records, in order. */
const pathsOf = (changes: ReadonlyArray<{ readonly path: string }>) =>
  changes.map((change) => change.path)

describe("decodeRawDiff", () => {
  it("decodes several records of mixed letters in git's order", () => {
    const output =
      record("000000 100644", [zero, one], "A", "added") +
      record("100644 100644", [one, two], "M", "edited") +
      record("100644 000000", [one, zero], "D", "gone") +
      record("100644 120000", [one, two], "T", "link") +
      record("100644 100755", [one, one], "M", "script") +
      record("100644 100755", [one, two], "M", "both")
    expect(decodeRawDiff(output)).toEqual(
      Result.succeed([
        { path: "added", status: PathChangeStatuses.Added },
        { path: "edited", status: PathChangeStatuses.Modified },
        { path: "gone", status: PathChangeStatuses.Deleted },
        { path: "link", status: PathChangeStatuses.TypeChanged },
        { path: "script", status: PathChangeStatuses.ModeChanged },
        { path: "both", status: PathChangeStatuses.Modified },
      ]),
    )
  })

  it("decodes 64-digit ids", () => {
    const output =
      record("100644 100644", [longOne, longTwo], "M", "a") +
      record("100644 100755", [longOne, longOne], "M", "b")
    expect(decodeRawDiff(output)).toEqual(
      Result.succeed([
        { path: "a", status: PathChangeStatuses.Modified },
        { path: "b", status: PathChangeStatuses.ModeChanged },
      ]),
    )
  })

  it("keeps a tab and a newline in a path", () => {
    const path = "a\tb\nc"
    const output = record("100644 100644", [one, two], "M", path)
    const status = PathChangeStatuses.Modified
    expect(decodeRawDiff(output)).toEqual(Result.succeed([{ path, status }]))
  })

  // F2 of review mxbo0bws-gnuxa2: the decoder runs under the project lock,
  // so a large diff must decode in linear time. This test asserts only the
  // order and completeness of 100,000 records; it holds no wall-clock bound
  // (F2 of review mxbokj7h-fa2gsv: one elapsed time at one size cannot show
  // linearity, and a bound makes the suite depend on machine load). That
  // the per-record copy of the list so far is caught is shown by a mutation
  // run the owner records apart, as for the heap probe of ruling 13.
  it("decodes 100,000 records in order", () => {
    const count = 100_000
    const paths = Array.from({ length: count }, (_, i) => `p${String(i)}`)
    const output = paths
      .map((path) => record("100644 100644", [one, two], "M", path))
      .join("")
    const decodedPaths = Result.map(decodeRawDiff(output), pathsOf)
    expect(decodedPaths).toEqual(Result.succeed(paths))
  })

  it("decodes empty output as no paths", () => {
    expect(decodeRawDiff("")).toEqual(Result.succeed([]))
  })

  const edit = (letter: string, path: string) =>
    record("100644 100644", [one, two], letter, path)
  const good = edit("M", "fine")
  const upper = "A".repeat(40)
  const mixed = record("100644 100644", [one, longTwo], "M", "a")
  const malformed = {
    "a rename with its score": edit("R100", "a"),
    "a copy": edit("C", "a"),
    "an unmerged entry": edit("U", "a"),
    "an unknown letter": edit("X", "a"),
    "a later malformed record": good + edit("Q", "b"),
    "a header with no path": `${good}:100644 100644 ${one} ${two} M\0`,
    "an empty path": edit("M", ""),
    "a cut record": `${good}:100644 100644 ${one}\0`,
    "a missing final NUL": good.slice(0, -1),
    "ids of different lengths": mixed,
    "a mode that is not octal": record("100694 100644", [one, two], "M", "a"),
    "a header without its colon": `100644 100644 ${one} ${two} M\0a\0`,
    "uppercase ids": record("100644 100644", [one, upper], "M", "a"),
  }

  it.each(Object.entries(malformed))("fails on %s", (_name, output) => {
    const failure = Option.getOrUndefined(
      Result.getFailure(decodeRawDiff(output)),
    )
    expect(failure).toBeInstanceOf(RawDiffUndecodable)
  })

  it("fails the whole output, never a shorter list", () => {
    const output = good + good + record("1 1", [one, two], "M", "c")
    const failure = Option.getOrUndefined(
      Result.getFailure(decodeRawDiff(output)),
    )
    expect(failure).toBeInstanceOf(RawDiffUndecodable)
  })
})
