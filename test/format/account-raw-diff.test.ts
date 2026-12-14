// The decoder of `git diff-tree -r -z --raw --no-abbrev -M` for `tl
// account` (dogfood-40b1 ruling 4; new behavior): both modes, both full
// ids, the status and a rename's two paths, each path the bytes git
// printed, decoded strictly. A path that is not UTF-8 is its own reason;
// an abbreviated id, an unknown status, a copy, output with no final NUL,
// or a header its status's grammar refuses (a score on anything but a
// rename, a rename's score missing or not three digits up to 100, sides
// absent or present against the status, an unknown mode, a modification
// that changes nothing; review mxml0ey0-tof2hb F5) is undecodable, never a
// shorter list. Counterexamples: abbreviated ids accepted; a lossy decode;
// a rename read as one path; `R`, `R101` or `A999` decoded.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import {
  TransitionKinds,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import type { PathTransition } from "../../src/domain/account.ts"
import { decodeAccountDiff } from "../../src/format/account-raw-diff.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { blob, bytesOf } from "../program/account-fake-git.ts"

const decode = decodeAccountDiff(strictUtf8)

/** The reason a decode failed, or null when it decoded. */
const reasonOf = (bytes: Uint8Array) =>
  Result.match(decode(bytes), {
    onFailure: (failed) => failed.reason,
    onSuccess: () => null,
  })

/** The target path of each change. */
const targetsOf = (changes: ReadonlyArray<PathTransition>) =>
  changes.map((change) => change.toPath)

const a = blob("a")
const b = blob("b")
const zero = "0".repeat(40)

describe("the account's raw diff decoder", () => {
  it("decodes no output as no change", () => {
    expect(decode(new Uint8Array())).toEqual(Result.succeed([]))
  })

  it("keeps both modes and both full ids of each kind of change", () => {
    const output =
      `:000000 100644 ${zero} ${a} A\0new.txt\0` +
      `:100644 000000 ${a} ${zero} D\0old.txt\0` +
      `:100644 100644 ${a} ${b} M\0edit.txt\0` +
      `:100644 100755 ${a} ${a} M\0run.sh\0` +
      `:100644 120000 ${a} ${b} T\0link\0`
    expect(decode(bytesOf(output))).toEqual(
      Result.succeed([
        {
          kind: TransitionKinds.Added,
          fromPath: "new.txt",
          toPath: "new.txt",
          fromMode: "000000",
          toMode: "100644",
          fromId: zero,
          toId: a,
        },
        {
          kind: TransitionKinds.Deleted,
          fromPath: "old.txt",
          toPath: "old.txt",
          fromMode: "100644",
          toMode: "000000",
          fromId: a,
          toId: zero,
        },
        {
          kind: TransitionKinds.Modified,
          fromPath: "edit.txt",
          toPath: "edit.txt",
          fromMode: "100644",
          toMode: "100644",
          fromId: a,
          toId: b,
        },
        {
          kind: TransitionKinds.ModeOnly,
          fromPath: "run.sh",
          toPath: "run.sh",
          fromMode: "100644",
          toMode: "100755",
          fromId: a,
          toId: a,
        },
        {
          kind: TransitionKinds.TypeChanged,
          fromPath: "link",
          toPath: "link",
          fromMode: "100644",
          toMode: "120000",
          fromId: a,
          toId: b,
        },
      ]),
    )
  })

  it("reads a rename's two paths, its score aside", () => {
    const output = `:100644 100644 ${a} ${b} R087\0old name\0new\tname\0`
    expect(decode(bytesOf(output))).toEqual(
      Result.succeed([
        {
          kind: TransitionKinds.Renamed,
          fromPath: "old name",
          toPath: "new\tname",
          fromMode: "100644",
          toMode: "100644",
          fromId: a,
          toId: b,
        },
      ]),
    )
  })

  it("keeps two names a lossy decode would merge as two", () => {
    const composed = "café"
    const decomposed = "café"
    const output =
      `:000000 100644 ${zero} ${a} A\0${composed}\0` +
      `:000000 100644 ${zero} ${b} A\0${decomposed}\0`
    const paths = Result.map(decode(bytesOf(output)), targetsOf)
    expect(paths).toEqual(Result.succeed([composed, decomposed]))
  })

  it("refuses a path that is not UTF-8 with its own reason", () => {
    const header = bytesOf(`:000000 100644 ${zero} ${a} A\0`)
    const bytes = new Uint8Array([...header, 0x61, 0xff, 0])
    expect(reasonOf(bytes)).toBe(UnsupportedReasons.PathNotUtf8)
  })

  it("refuses an abbreviated id, an unknown status and a copy", () => {
    const short = a.slice(0, 7)
    expect(reasonOf(bytesOf(`:100644 100644 ${short} ${b} M\0x\0`))).toBe(
      UnsupportedReasons.ReadUndecodable,
    )
    expect(reasonOf(bytesOf(`:100644 100644 ${a} ${b} X\0x\0`))).toBe(
      UnsupportedReasons.ReadUndecodable,
    )
    expect(reasonOf(bytesOf(`:100644 100644 ${a} ${b} C100\0x\0y\0`))).toBe(
      UnsupportedReasons.ReadUndecodable,
    )
  })

  it("refuses a header its status's grammar does not allow", () => {
    const malformed = [
      `:100644 100644 ${a} ${b} R\0x\0y\0`,
      `:100644 100644 ${a} ${b} R101\0x\0y\0`,
      `:100644 100644 ${a} ${b} R87\0x\0y\0`,
      `:100644 100644 ${a} ${b} R0870\0x\0y\0`,
      `:000000 100644 ${zero} ${a} A999\0x\0`,
      `:100644 100644 ${a} ${b} M050\0x\0`,
      `:100644 000000 ${a} ${zero} D1\0x\0`,
      `:100644 100644 ${a} ${b} T\0x\0`,
      `:100644 100644 ${a} ${b} A\0x\0`,
      `:000000 100644 ${a} ${b} A\0x\0`,
      `:100644 100644 ${a} ${zero} D\0x\0`,
      `:100644 000000 ${a} ${b} D\0x\0`,
      `:100644 100644 ${a} ${a} M\0x\0`,
      `:000000 100644 ${zero} ${a} M\0x\0`,
      `:100644 100664 ${a} ${b} M\0x\0`,
      `:100644 100644 ${zero} ${b} M\0x\0`,
      `:000000 000000 ${zero} ${zero} R100\0x\0y\0`,
    ]
    expect(malformed.map((output) => reasonOf(bytesOf(output)))).toEqual(
      malformed.map(() => UnsupportedReasons.ReadUndecodable),
    )
    const scores = [`R000`, `R050`, `R100`].map((status) =>
      reasonOf(bytesOf(`:100644 100644 ${a} ${b} ${status}\0x\0y\0`)),
    )
    expect(scores).toEqual([null, null, null])
  })

  it("refuses output cut short or without its final NUL", () => {
    const record = `:100644 100644 ${a} ${b} M\0x`
    expect(reasonOf(bytesOf(record))).toBe(UnsupportedReasons.ReadUndecodable)
    expect(reasonOf(bytesOf(`:100644 100644 ${a} ${b} R100\0x\0`))).toBe(
      UnsupportedReasons.ReadUndecodable,
    )
  })
})
