// `tl account`'s self-check (dogfood-40b1 ruling 2; new behavior): the
// rows compose to the base-to-final diff at the level of content, each
// path's object id and mode, never its name alone. A link read altered so
// its paths match but one path's content differs, or only its mode,
// fails the check, which is printed with the path, and the account is not
// complete. Counterexamples: a comparison of path names; one that ignores
// modes; a check that always passes.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { SelfCheckResults } from "../../src/domain/account-vocabularies.ts"
import { closed } from "../features/account-fixtures.ts"
import { accountOver, blob, bytesOf } from "./account-fake-git.ts"
import { implemented, repository, stopOf, trees } from "./account-trees.ts"

/** The implementer's link, as the fake git names it. */
const implementerLink = `${trees.open}..${trees.implemented}`

/** The implementer's read of a.txt, from blob a to `id` with `mode`. */
const alteredRead = (mode: string, id: string) =>
  bytesOf(`:100644 ${mode} ${blob("a")} ${id} M\0a.txt\0`)

/** The session closed after its implementer. */
const events = [...implemented, closed()]

describe("tl account's self-check", () => {
  it.effect("passes when the rows compose to the base-to-final diff", () =>
    Effect.gen(function* () {
      const account = yield* accountOver(events, repository, {
        outputs: { [implementerLink]: alteredRead("100644", blob("2")) },
      })
      expect(account.selfCheck).toBe(SelfCheckResults.Passed)
      expect(account.complete).toBe(true)
    }),
  )

  it.effect("fails when one path's content differs and the names match", () =>
    Effect.gen(function* () {
      const account = yield* accountOver(events, repository, {
        outputs: { [implementerLink]: alteredRead("100644", blob("9")) },
      })
      expect(account.selfCheck).toBe(SelfCheckResults.Failed)
      expect(account.mismatches).toEqual(["a.txt"])
      expect(account.complete).toBe(false)
      expect(stopOf(account)).toBeNull()
    }),
  )

  it.effect("fails when only one path's mode differs", () =>
    Effect.gen(function* () {
      const account = yield* accountOver(events, repository, {
        outputs: { [implementerLink]: alteredRead("100755", blob("2")) },
      })
      expect(account.selfCheck).toBe(SelfCheckResults.Failed)
      expect(account.mismatches).toEqual(["a.txt"])
      expect(account.complete).toBe(false)
    }),
  )
})
