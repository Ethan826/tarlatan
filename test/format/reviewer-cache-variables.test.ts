// Dogfood-33 ruling 4: the configuration's optional
// `reviewerCacheVariables`, decoded through the whole file. Absent and
// `[]` decode to empty; a name is 1 to 64 characters of `A-Z`, `0-9` and
// `_`, not starting with a digit, none of the reserved names and none
// starting `GIT_`, `CODEX_` or `OPENAI_`, with no repeat. Every refusal is
// `ConfigUndecodable` with the exact `reviewerCacheVariables[i]` reason,
// placed first and after a valid name; a repeat names its own index; a
// value that is not an array refuses. Counterexamples: any string
// accepted; a reserved name or prefix accepted; only the first element
// checked; a duplicate accepted. New behavior; at the base (fe5c0d1) the
// key is unknown and refuses every file that holds it.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { decoded, file } from "./tarlatan-config-fixtures.ts"

/** The decoded names of a file holding `value`, or its refusal's reason. */
const namesOf = (value: unknown) =>
  Result.match(
    decoded(
      value === undefined ? file() : file({ reviewerCacheVariables: value }),
    ),
    {
      onSuccess: (config): unknown => config.reviewerCacheVariables,
      onFailure: (failure): unknown => ({ refused: failure.reason }),
    },
  )

/** The reason the name rule gives, written out. */
const nameRule =
  "expected 1 to 64 characters of A-Z, 0-9 and _, starting with a letter or _"

/** The refusal at index `index` for `reason`. */
const refusedAt = (index: number, reason: string) => ({
  refused: `reviewerCacheVariables[${String(index)}]: ${reason}`,
})

/** Each name the rule refuses, as a value of the list. */
const malformed: ReadonlyArray<readonly [string, unknown]> = [
  ["a lower-case name", "gocache"],
  ["a mixed-case name", "GoCache"],
  ["a bad first character", "1A"],
  ["a bad later character", "A-B"],
  ["an empty name", ""],
  ["a 65-character name", "A".repeat(65)],
  ["a non-string element", 7],
  ["a null element", null],
]

/** Every name the review reserves. */
const reservedNames = [
  "TMPDIR",
  "TMP",
  "TEMP",
  "TMPPREFIX",
  "XDG_CACHE_HOME",
  "HOME",
  "CODEX_HOME",
  "PATH",
]

/** A name for each reserved prefix, and the prefix. */
const reservedPrefixes = [
  ["GIT_DIR", "GIT_"],
  ["CODEX_X", "CODEX_"],
  ["OPENAI_KEY", "OPENAI_"],
] as const

describe("reviewerCacheVariables decodes (ruling 4)", () => {
  it("absent and [] to empty", () => {
    expect(namesOf(undefined)).toEqual([])
    expect(namesOf([])).toEqual([])
  })

  it("valid names, in order, of 1 and 64 characters", () => {
    expect(namesOf(["GOCACHE"])).toEqual(["GOCACHE"])
    expect(namesOf(["GOCACHE", "GOLANGCI_LINT_CACHE"])).toEqual([
      "GOCACHE",
      "GOLANGCI_LINT_CACHE",
    ])
    expect(namesOf(["A"])).toEqual(["A"])
    expect(namesOf(["_"])).toEqual(["_"])
    expect(namesOf(["A".repeat(64)])).toEqual(["A".repeat(64)])
    expect(namesOf(["_X9"])).toEqual(["_X9"])
  })
})

describe("reviewerCacheVariables refuses (ruling 4)", () => {
  it.each(malformed)("%s, first and after a valid name", (_name, value) => {
    expect(namesOf([value])).toEqual(refusedAt(0, nameRule))
    expect(namesOf(["GOCACHE", value])).toEqual(refusedAt(1, nameRule))
  })

  it.each(reservedNames)("the reserved name %s, first and later", (name) => {
    expect(namesOf([name])).toEqual(refusedAt(0, `reserved name "${name}"`))
    expect(namesOf(["GOCACHE", name])).toEqual(
      refusedAt(1, `reserved name "${name}"`),
    )
  })

  it.each(reservedPrefixes)(
    "%s, a reserved prefix, first and later",
    (name, prefix) => {
      expect(namesOf([name])).toEqual(
        refusedAt(0, `reserved prefix "${prefix}"`),
      )
      expect(namesOf(["GOCACHE", name])).toEqual(
        refusedAt(1, `reserved prefix "${prefix}"`),
      )
    },
  )

  it("a repeat, naming the repeat's index", () => {
    expect(namesOf(["A", "B", "A"])).toEqual(refusedAt(2, 'duplicate "A"'))
    expect(namesOf(["A", "A"])).toEqual(refusedAt(1, 'duplicate "A"'))
  })

  it("a value that is not an array", () => {
    const notAList = { refused: "reviewerCacheVariables: expected an array" }
    expect(namesOf("GOCACHE")).toEqual(notAList)
    expect(namesOf({ GOCACHE: true })).toEqual(notAList)
    expect(namesOf(null)).toEqual(notAList)
  })
})
