// `tl change --by owner|coordinator --note <reason>` (dogfood-22 owner
// ruling 9, task review F12): both orders parse, the note is kept as
// given and counted in code points, and every malformed form is a usage
// error. Through `main` each refused form exits 2 with stdout empty and
// the reason on stderr, before any configuration is read (the
// configuration named here does not exist); a NUL in the note is checked
// at `main`'s argv-array entry, since a real argv cannot hold one.
import { describe, expect, it } from "@effect/vitest"
import { Console, Effect, Option, Result } from "effect"
import {
  type ChangeAuthor,
  ChangeAuthors,
} from "../../src/domain/change-events.ts"
import { parseArguments, RecordChange } from "../../src/facade/cli-arguments.ts"
import { main } from "../../src/facade/cli.ts"
import { capturing } from "../program/production-harness-run.ts"

const config = ["--config", "/nonexistent/tarlatan.json"]

/** A supplementary character: one code point, two UTF-16 units. */
const wide = String.fromCodePoint(0x1f600)

/** The line separator, U+2028. */
const lineSeparator = String.fromCodePoint(0x2028)

/** The paragraph separator, U+2029. */
const paragraphSeparator = String.fromCodePoint(0x2029)

const parsed = (...words: ReadonlyArray<string>) =>
  Result.map(parseArguments([...config, ...words]), (run) => run.command)

/** The usage error's message for `words`, or none when they parse. */
const usageMessage = (...words: ReadonlyArray<string>) =>
  Result.match(parseArguments([...config, ...words]), {
    onFailure: (error) => Option.some(error.message),
    onSuccess: () => Option.none(),
  })

/** `main` over `words` with a captured console: status, stdout, stderr. */
const mainRun = (words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const console = capturing(out, err)
    const argv = [...config, ...words]
    const status = yield* Effect.provideService(
      main(argv, {}),
      Console.Console,
      console,
    )
    return { status, out, err: err.join("\n") }
  })

const change = (...rest: ReadonlyArray<string>) => ["change", ...rest]

/** The command `change --by <by> --note <note>` parses to. */
const recorded = (by: ChangeAuthor, note: string) =>
  Result.succeed(new RecordChange({ by, note }))

describe("change: parsing", () => {
  it("parses --by and --note in either order", () => {
    const first = parsed(...change("--by", "owner", "--note", "x"))
    expect(first).toEqual(recorded(ChangeAuthors.Owner, "x"))
    const second = parsed(...change("--note", "x", "--by", "coordinator"))
    expect(second).toEqual(recorded(ChangeAuthors.Coordinator, "x"))
  })

  it("keeps 500 supplementary code points and surrounding spaces", () => {
    const long = wide.repeat(500)
    const longNote = parsed(...change("--by", "owner", "--note", long))
    expect(longNote).toEqual(recorded(ChangeAuthors.Owner, long))
    const spaced = parsed(...change("--by", "owner", "--note", "  a b  "))
    expect(spaced).toEqual(recorded(ChangeAuthors.Owner, "  a b  "))
  })

  it("names a missing flag, a repeated one and an unknown one", () => {
    const noBy = usageMessage(...change("--note", "x"))
    expect(noBy).toEqual(Option.some("--by is required"))
    const noNote = usageMessage(...change("--by", "owner"))
    expect(noNote).toEqual(Option.some("--note is required"))
    const twice = change("--by", "owner", "--by", "owner", "--note", "x")
    expect(usageMessage(...twice)).toEqual(Option.some("--by is given twice"))
    const follow = change("--by", "owner", "--note", "x", "--follow")
    const unknown = Option.some("unknown argument: --follow")
    expect(usageMessage(...follow)).toEqual(unknown)
  })

  // F1 of review mxbo0bws-gnuxa2: the shared flag reader takes any word
  // after a valued flag, so these parsed with the note `--follow` or
  // `--note`.
  it("refuses a flag word where a value is expected", () => {
    const noteFollow = change("--by", "owner", "--note", "--follow")
    const follow = usageMessage(...noteFollow)
    expect(follow).toEqual(Option.some("--note needs a value, not --follow"))
    const twice = usageMessage(...change("--by", "owner", "--note", "--note"))
    expect(twice).toEqual(Option.some("--note needs a value, not --note"))
    const noBy = usageMessage(...change("--by", "--note", "x"))
    expect(noBy).toEqual(Option.some("--by needs a value, not --note"))
  })

  // F3 of review mxbokj7h-fa2gsv: a note of prose that begins with two
  // hyphens is one value, not a flag word, and is kept verbatim.
  it("keeps a note of prose that begins with two hyphens", () => {
    const note = "--fix the heading"
    const prose = parsed(...change("--by", "owner", "--note", note))
    expect(prose).toEqual(recorded(ChangeAuthors.Owner, note))
    const first = parsed(...change("--note", note, "--by", "coordinator"))
    expect(first).toEqual(recorded(ChangeAuthors.Coordinator, note))
  })

  // F2 of review mxbvqw33-4dt0dy: a one-word note such as `--fix` meets
  // every rule of a ChangeNote and is no flag `change` reads.
  it("keeps a one-word note that begins with two hyphens", () => {
    const last = parsed(...change("--by", "owner", "--note", "--fix"))
    expect(last).toEqual(recorded(ChangeAuthors.Owner, "--fix"))
    const first = parsed(...change("--note", "--fix", "--by", "coordinator"))
    expect(first).toEqual(recorded(ChangeAuthors.Coordinator, "--fix"))
  })
})

/** `change --by owner --note <note>`. */
const noted = (note: string) => change("--by", "owner", "--note", note)

/** Every malformed form, each a usage error. */
const malformed: ReadonlyArray<ReadonlyArray<string>> = [
  change("--note", "x"),
  change("--by", "owner"),
  change("--by", "owner", "--by", "owner", "--note", "x"),
  change("--by", "owner", "--note", "x", "--note", "y"),
  change("--by", "admin", "--note", "x"),
  change("--by", "owner", "--note", "x", "--follow"),
  change("extra", "--by", "owner", "--note", "x"),
  change("--by", "owner", "--note", "x", "extra"),
  change("--by", "owner", "--note", "--follow"),
  change("--by", "owner", "--note", "--note"),
  change("--note", "--by", "owner"),
  noted(""),
  noted("   "),
  noted(wide.repeat(501)),
  noted("a\nb"),
  noted("a\rb"),
  noted("a\tb"),
  noted("a\u007fb"),
  noted("a\u0085b"),
  noted(`a${lineSeparator}b`),
  noted(`a${paragraphSeparator}b`),
  noted("a\u0000b"),
]

/**
 * One malformed form through `main`: exit 2, stdout empty, and on stderr
 * the parser's own reason and the usage line naming `change`.
 */
const refusedThroughMain = (words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const run = yield* mainRun(words)
    const message = Option.getOrElse(usageMessage(...words), () => "parsed")
    expect(message).not.toBe("parsed")
    expect([run.status, run.out]).toEqual([2, []])
    expect(run.err).toContain(message)
    expect(run.err).toContain("change --by owner|coordinator --note")
  })

/** Every malformed form through `main`. */
const everyRefused = () =>
  Effect.asVoid(Effect.forEach(malformed, refusedThroughMain))

describe("change: usage errors through main", () => {
  it.effect("each exits 2, stdout empty, reason on stderr", everyRefused)
})
