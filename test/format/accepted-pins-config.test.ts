// Dogfood-29 ruling 2: the configuration's `acceptedPins`, decoded as
// strictly as the rest of the file. Absent or `[]` is the empty list; a
// valid entry, several distinct ones, a pre-release, the verified version
// and a note of exactly 500 code points (some outside the Basic
// Multilingual Plane) decode. Anything else refuses the whole file with
// `ConfigUndecodable`, the reason naming `acceptedPins` and, for an entry,
// its index and field. Counterexamples: a decoder that drops an unknown key
// or a `claude` entry; a version checked by prefix; a pre-release with an
// empty identifier (`-.`, `alpha..2`) let through; a note counted in
// UTF-16 units or checked for newlines only; an index always 0; a
// duplicate reported at its first entry.
import { describe, expect, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { ConfigUndecodable } from "../../src/format/tarlatan-config.ts"
import { decoded, file } from "./tarlatan-config-fixtures.ts"

/** A valid entry for `version` with `note`. */
const entry = (version: string, note = "E1 and E2 passed; probe-0174.md.") => ({
  client: Clients.Codex,
  version,
  note,
})

/** The accepted version of these tests. */
const accepted = "codex-cli 0.174.0"

/** The decoded `acceptedPins` of a file holding `value`, or the reason. */
const acceptedOf = (value: unknown) =>
  Result.match(decoded(file({ acceptedPins: value })), {
    onSuccess: (config): unknown => config.acceptedPins,
    onFailure: (failure): unknown => ({ refused: failure.reason }),
  })

/** The reason a file holding `value` is refused, or `decoded`. */
const reasonOf = (value: unknown): string =>
  Result.match(decoded(file({ acceptedPins: value })), {
    onSuccess: () => "decoded",
    onFailure: (failure) => failure.reason,
  })

/** Whether a file holding `value` is refused with a `ConfigUndecodable`. */
const refusedFile = (value: unknown): boolean =>
  Result.match(decoded(file({ acceptedPins: value })), {
    onSuccess: () => false,
    onFailure: (failure) => Schema.is(ConfigUndecodable)(failure),
  })

/** `count` code points, half of them outside the BMP. */
const notePoints = (count: number) =>
  "\u{1F600}".repeat(Math.ceil(count / 2)) + "n".repeat(Math.floor(count / 2))

describe("acceptedPins defaults (ruling 2)", () => {
  it("decodes an absent key and an empty list to the empty list", () => {
    const absent = Result.map(decoded(file()), (config) => config.acceptedPins)
    expect(absent).toEqual(Result.succeed([]))
    expect(acceptedOf([])).toEqual([])
  })
})

describe("acceptedPins entries that decode (ruling 2)", () => {
  it("decodes one valid entry", () => {
    expect(acceptedOf([entry(accepted)])).toEqual([entry(accepted)])
  })
  it("decodes several distinct entries in the file's order", () => {
    const several = [
      entry(accepted, "First."),
      entry("codex-cli 0.175.0", "Second."),
      entry("codex-cli 1.0.10", "Third."),
    ]
    expect(acceptedOf(several)).toEqual(several)
  })
  it("decodes a pre-release of letters, digits and dots", () => {
    const pre = [entry("codex-cli 0.175.0-alpha.2")]
    expect(acceptedOf(pre)).toEqual(pre)
  })
  it("decodes an entry naming the verified version", () => {
    const verified = [entry("codex-cli 0.170.0")]
    expect(acceptedOf(verified)).toEqual(verified)
  })
  it("decodes a note of exactly 500 code points, 750 UTF-16 units", () => {
    const note = notePoints(500)
    expect(Array.from(note)).toHaveLength(500)
    expect(note.length).toBe(750)
    const long = [entry(accepted, note)]
    expect(acceptedOf(long)).toEqual(long)
  })
})

describe("acceptedPins refused (ruling 2)", () => {
  it("refuses a list that is not an array, naming the field alone", () => {
    for (const value of [{ version: accepted }, accepted, 1]) {
      expect(refusedFile(value)).toBe(true)
      expect(reasonOf(value)).toMatch(/^acceptedPins: /)
    }
  })
  it("refuses an entry that is not an object, naming its index", () => {
    for (const value of [accepted, [entry(accepted)], null]) {
      expect(reasonOf([value])).toMatch(/^acceptedPins\[0\]: /)
    }
  })
  it("refuses an unknown key and a missing key, naming them", () => {
    const extra = { ...entry(accepted), probe: "E1" }
    expect(reasonOf([extra])).toBe("acceptedPins[0]: unknown key probe")
    const noNote = { client: Clients.Codex, version: accepted }
    expect(reasonOf([noNote])).toBe("acceptedPins[0]: missing key note")
    const noVersion = { client: Clients.Codex, note: "Probe passed." }
    expect(reasonOf([noVersion])).toBe("acceptedPins[0]: missing key version")
  })
  it("refuses a claude entry, and any client but codex", () => {
    for (const client of [Clients.Claude, "Codex", 1]) {
      const other = { ...entry(accepted), client }
      expect(refusedFile([other])).toBe(true)
      expect(reasonOf([other])).toMatch(/^acceptedPins\[0\]\.client: /)
    }
  })
  it("refuses a version codex --version would not print", () => {
    for (const version of [
      "0.174.0",
      "codex-cli 0.174",
      "codex-cli 0.174.0 ",
      " codex-cli 0.174.0",
      "codex-cli 0.074.0",
      "codex-cli 00.174.0",
      "codex-cli 0.174.0-",
      "codex-cli 0.174.0-rc_1",
      "codex-cli 0.174.0\n",
      "codex-cli  0.174.0",
      "(no Codex pin configured)",
      "",
    ]) {
      expect(reasonOf([entry(version)])).toMatch(
        /^acceptedPins\[0\]\.version: /,
      )
    }
    expect(reasonOf([{ ...entry(accepted), version: 174 }])).toMatch(
      /^acceptedPins\[0\]\.version: /,
    )
  })
  it("refuses a pre-release with an empty identifier, naming its index", () => {
    for (const version of [
      "codex-cli 0.174.0-.",
      "codex-cli 0.174.0-alpha..2",
      "codex-cli 0.174.0-.alpha",
      "codex-cli 0.174.0-alpha.",
    ]) {
      expect(refusedFile([entry(accepted), entry(version)])).toBe(true)
      expect(reasonOf([entry(accepted), entry(version)])).toBe(
        "acceptedPins[1].version: " +
          "expected codex-cli <major>.<minor>.<patch>[-<pre-release>]",
      )
    }
    const dotted = [entry("codex-cli 0.175.0-rc.1.2")]
    expect(acceptedOf(dotted)).toEqual(dotted)
  })
  it("refuses a note that breaks a change's note rules", () => {
    for (const note of [
      "",
      "   ",
      notePoints(501),
      "Line one\nline two",
      "Tab\there",
      "Separator here (escaped)",
      "Paragraph here",
      "Next line\u0085here",
      "Separator here",
      "Return\rhere",
    ]) {
      expect(reasonOf([entry(accepted, note)])).toMatch(
        /^acceptedPins\[0\]\.note: /,
      )
    }
  })
  it("names the index of a bad entry after a good one", () => {
    const badVersion = [entry(accepted), entry("0.175.0")]
    expect(reasonOf(badVersion)).toMatch(/^acceptedPins\[1\]\.version: /)
    const badNote = [entry(accepted), entry("codex-cli 0.175.0", "")]
    expect(reasonOf(badNote)).toMatch(/^acceptedPins\[1\]\.note: /)
  })
  it("refuses a duplicate version at the later entry's index", () => {
    const twice = [
      entry(accepted, "First."),
      entry("codex-cli 0.175.0"),
      entry(accepted, "Again."),
    ]
    const duplicate = `acceptedPins[2].version: duplicate "${accepted}"`
    expect(reasonOf(twice)).toBe(duplicate)
  })
})
