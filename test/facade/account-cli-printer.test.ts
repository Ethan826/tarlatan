// `tl account`'s printout and exit status for what real git cannot print
// (review mxml0ey0-tof2hb F6; new behavior): a link read that disagrees
// with the base-to-final read in one path's content alone, or in its mode
// alone, and an undecodable read. Each goes through the facade's printer,
// `accountPrinted`, the one `main` prints the account with, over
// Program's account and a made-up git: a failed self-check prints in full,
// names the path and exits 3, in Markdown and in JSON; an undecodable read
// prints its stop at the implementer and exits 3; the read that agrees
// exits 0. Counterexamples: exit 0 on a failed self-check; a self-check
// that compares path names or ignores modes; an undecodable read as no
// change.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import {
  SelfCheckResults,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import { Account } from "../../src/domain/account.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import {
  accountPrinted,
  incompleteAccountStatus,
} from "../../src/facade/cli-print.ts"
import { closed } from "../features/account-fixtures.ts"
import { accountOver, blob, bytesOf } from "../program/account-fake-git.ts"
import {
  at,
  implemented,
  repository,
  stopOf,
  trees,
} from "../program/account-trees.ts"

/** The implementer's link, as the fake git names it. */
const implementerLink = `${trees.open}..${trees.implemented}`

/** The implementer's read of a.txt, from blob a to `id` with `mode`. */
const alteredRead = (mode: string, id: string) =>
  bytesOf(`:100644 ${mode} ${blob("a")} ${id} M\0a.txt\0`)

/** The session closed after its implementer. */
const events = [...implemented, closed()]

/** The account over the implementer's read `read`, printed. */
const printedOver = (read: Uint8Array, json: boolean) =>
  accountPrinted(
    new ShowAccount({ session: Option.none(), json }),
    accountOver(events, repository, { outputs: { [implementerLink]: read } }),
  )

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** A read whose content alone differs, and one whose mode alone does. */
const disagreeing = [
  alteredRead("100644", blob("9")),
  alteredRead("100755", blob("2")),
]

describe("tl account's printout of a failed check or read", () => {
  it.effect("exits 3 on a content-only or mode-only mismatch", () =>
    Effect.gen(function* () {
      for (const read of disagreeing) {
        const markdown = yield* printedOver(read, false)
        const json = yield* printedOver(read, true)
        expect([markdown.status, json.status]).toEqual([
          incompleteAccountStatus,
          incompleteAccountStatus,
        ])
        expect(markdown.text).toContain(
          "- Self-check: failed; inconsistent: `a.txt`",
        )
        expect(markdown.text).toContain("- Complete: no")
        const account = yield* decodedJson(json.text)
        expect([account.selfCheck, account.mismatches]).toEqual([
          SelfCheckResults.Failed,
          ["a.txt"],
        ])
        expect(stopOf(account)).toBeNull()
      }
    }),
  )

  it.effect("exits 0 when the read agrees", () =>
    Effect.gen(function* () {
      const agreeing = alteredRead("100644", blob("2"))
      const markdown = yield* printedOver(agreeing, false)
      expect(markdown.status).toBe(0)
      expect(markdown.text).toContain("- Self-check: passed")
    }),
  )

  it.effect("exits 3 on an undecodable read, stopped at the implementer", () =>
    Effect.gen(function* () {
      const markdown = yield* printedOver(bytesOf("not a diff"), false)
      const json = yield* printedOver(bytesOf("not a diff"), true)
      expect([markdown.status, json.status]).toEqual([
        incompleteAccountStatus,
        incompleteAccountStatus,
      ])
      expect(markdown.text).toContain(
        "unsupported: git read undecodable, at 6 (op op-1)",
      )
      expect(markdown.text).toContain("- Self-check: not run")
      expect(stopOf(yield* decodedJson(json.text))).toEqual([
        UnsupportedReasons.ReadUndecodable,
        at(6, 1),
      ])
    }),
  )
})
