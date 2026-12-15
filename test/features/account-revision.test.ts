// Which `--to` revisions are accepted (owner ruling R7, gate
// mxnuzell-xkvex0 F1 and F5; new behavior, replacing review
// mxncve6r-hqjbjs F1's spelling guard): only a full commit id, 40 or 64
// lowercase hexadecimal digits. A branch (`RELEASE` and `landing` alike),
// `HEAD`, `landing@{upstream}`, `:/text`, an abbreviated id, an uppercase
// id and an id of another width are not. Counterexamples:
// `landing@{upstream}` accepted, as the spelling guard did; `RELEASE`
// treated otherwise than `landing`; an abbreviated id passed to git.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { fullCommitId } from "../../src/features/account-revision.ts"

/** Revisions that are not a full commit id. */
const refused = [
  "landing",
  "RELEASE",
  "refs/heads/RELEASE",
  "HEAD",
  "@",
  "landing@{upstream}",
  "@{upstream}",
  ":/fix",
  "a".repeat(40) + "^{commit}",
  "abc1234",
  "a".repeat(39),
  "a".repeat(41),
  "a".repeat(63),
  "A".repeat(40),
  "g".repeat(40),
  "",
  "-x",
]

/** The full commit ids of either width. */
const accepted = ["a".repeat(40), "0123456789abcdef".repeat(4)]

describe("a --to revision", () => {
  it("is refused unless it is a full commit id", () => {
    for (const revision of refused) {
      expect([revision, fullCommitId(revision)]).toEqual([
        revision,
        Option.none(),
      ])
    }
  })

  it("is accepted as a full commit id of 40 or 64 digits", () => {
    for (const revision of accepted) {
      expect(Option.getOrNull(fullCommitId(revision))).toBe(revision)
    }
  })
})
