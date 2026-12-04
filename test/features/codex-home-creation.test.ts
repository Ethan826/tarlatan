// A failed creation of a Codex home directory stays in the refusal
// (dogfood-9 finding D9-REVIEW-19): when the reading after the attempt
// still refuses the directory, its reasons end with what prevented
// creating it; a failure beside a directory that is now usable (it
// appeared first) adds nothing, and a failure is never moved to another
// directory's reasons.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  CodexEntryFound,
  CodexHomeReading,
} from "../../src/domain/codex-home.ts"
import { HomeAbsent } from "../../src/domain/git-home.ts"
import {
  type CodexHomeCreation,
  judgeCodexHome,
  judgeCodexHomeBeforeCreation,
  nothingCreated,
} from "../../src/features/codex-home.ts"

const path = "/state/codex-home"

/** A private directory of tarlatan's user. */
const usable = {
  link: false,
  directory: true,
  regular: false,
  mode: 0o700,
  links: 2,
  ownerUid: 501,
  userUid: 501,
}

/** A reading whose three directories are usable, with no forbidden entry. */
const good = {
  root: new CodexEntryFound(usable),
  home: new CodexEntryFound(usable),
  codex: new CodexEntryFound(usable),
  login: new HomeAbsent(),
  planted: [],
  uninspected: [],
}

/** The message `mkdir` fails with on a read-only file system. */
const readOnly = "EROFS: read-only file system, mkdir '/state/codex-home/codex'"

/** The message `mkdir` fails with when the parent may not be written. */
const denied = "EACCES: permission denied, mkdir '/state/codex-home'"

const reasons = (reading: CodexHomeReading, creation: CodexHomeCreation) =>
  Result.match(judgeCodexHome(path, reading, creation), {
    onSuccess: () => [],
    onFailure: (refused) => refused.reasons,
  })

const reasonsBeforeCreation = (
  reading: CodexHomeReading,
  root: Option.Option<string>,
) =>
  Result.match(judgeCodexHomeBeforeCreation(path, reading, root), {
    onSuccess: () => [],
    onFailure: (refused) => refused.reasons,
  })

describe("judgeCodexHome with a failed creation", () => {
  it(
    "names the failure after the reason of the directory still missing, " +
      "and only there",
    () => {
      const reading = new CodexHomeReading({ ...good, codex: new HomeAbsent() })
      expect(
        reasons(reading, { ...nothingCreated, codex: Option.some(readOnly) }),
      ).toEqual([
        "codex/ is missing",
        `codex/ could not be created: ${readOnly}`,
      ])
      expect(reasons(reading, nothingCreated)).toEqual(["codex/ is missing"])
    },
  )

  it(
    "names the failure after the reasons of a directory that is there " +
      "but unusable",
    () => {
      const reading = new CodexHomeReading({
        ...good,
        home: new CodexEntryFound({ ...usable, mode: 0o755 }),
      })
      expect(
        reasons(reading, { ...nothingCreated, home: Option.some(readOnly) }),
      ).toEqual([
        "home/ has mode 755, not 700",
        `home/ could not be created: ${readOnly}`,
      ])
    },
  )

  it("adds nothing for a failure beside a directory that is now usable", () => {
    const failedEverywhere = {
      root: Option.some(denied),
      home: Option.some(readOnly),
      codex: Option.some(readOnly),
    }
    expect(
      judgeCodexHome(path, new CodexHomeReading(good), failedEverywhere),
    ).toEqual(Result.void)
  })
})

describe(
  "judgeCodexHomeBeforeCreation with " + "a failed creation of codex-home",
  () => {
    it("names the failure after codex-home's reason", () => {
      const reading = new CodexHomeReading({ ...good, root: new HomeAbsent() })
      expect(reasonsBeforeCreation(reading, Option.some(denied))).toEqual([
        "codex-home is missing",
        `codex-home could not be created: ${denied}`,
      ])
      expect(
        reasonsBeforeCreation(new CodexHomeReading(good), Option.some(denied)),
      ).toEqual([])
    })
  },
)
