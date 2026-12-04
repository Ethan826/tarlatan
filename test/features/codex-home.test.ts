// The reviewer's Codex home, login and pin (dogfood-9 owner rulings 1, 4
// and 5): each of codex-home, home/ and codex/ a real directory, not a
// link, owned by tarlatan's user, mode exactly 0700 with no special bit,
// with entries allowed, and none of the forbidden entries present; the
// login a regular file that is not a link and has no other hard link; the configured Codex pin the
// verified one. Before Program creates a missing subdirectory, what
// already exists is judged alone. The owner case is here because a test
// cannot make a directory another user owns; the rest also run on disk
// in test/program/codex-home.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  CodexEntryFound,
  CodexEntryUnchecked,
  CodexEntryUninspected,
  CodexHomeReading,
  CodexHomeRefused,
} from "../../src/domain/codex-home.ts"
import { HomeAbsent, HomeUnreadable } from "../../src/domain/git-home.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import {
  directoriesToCreate,
  judgeCodexHome,
  judgeCodexHomeBeforeCreation,
  loginPresent,
  nothingCreated,
  requireVerifiedPin,
} from "../../src/features/codex-home.ts"

const path = "/state/codex-home"

/** A private directory of tarlatan's user, which the Codex home allows whatever it holds. */
const usable = {
  link: false,
  directory: true,
  regular: false,
  mode: 0o700,
  links: 2,
  ownerUid: 501,
  userUid: 501,
}

/** A regular file of tarlatan's user: the login as the owner's one-time login leaves it. */
const file = {
  ...usable,
  directory: false,
  regular: true,
  mode: 0o600,
  links: 1,
}

/** A reading whose three directories are usable, with the login and no forbidden entry. */
const good = {
  root: new CodexEntryFound(usable),
  home: new CodexEntryFound(usable),
  codex: new CodexEntryFound(usable),
  login: new CodexEntryFound(file),
  planted: [],
  uninspected: [],
}

/** The reason an uninspected `entry`, whose `lstat` failed with EACCES, is refused with. */
const uninspectedReason = (entry: string) =>
  `could not inspect ${entry}, which the reviewer would load if present: EACCES`

const reasons = (reading: CodexHomeReading) =>
  Result.match(judgeCodexHome(path, reading, nothingCreated), {
    onSuccess: () => [],
    onFailure: (refused) => refused.reasons,
  })

const reasonsBeforeCreation = (reading: CodexHomeReading) =>
  Result.match(judgeCodexHomeBeforeCreation(path, reading, Option.none()), {
    onSuccess: () => [],
    onFailure: (refused) => refused.reasons,
  })

describe("judgeCodexHome", () => {
  it("passes three private directories of tarlatan's user, entries and all", () => {
    expect(
      judgeCodexHome(path, new CodexHomeReading(good), nothingCreated),
    ).toEqual(Result.void)
  })

  it("refuses with the path and every reason, directories first, in the order codex-home, home/, codex/", () => {
    const reading = new CodexHomeReading({
      ...good,
      root: new CodexEntryFound({ ...usable, mode: 0o755 }),
      home: new CodexEntryFound({ ...usable, link: true, directory: false }),
      codex: new CodexEntryFound({ ...usable, ownerUid: 0 }),
      planted: ["codex/config.toml", "home/.agents"],
    })
    const refused = Result.match(
      judgeCodexHome(path, reading, nothingCreated),
      { onSuccess: () => undefined, onFailure: (failure) => failure },
    )
    expect(refused).toBeInstanceOf(CodexHomeRefused)
    expect(refused).toMatchObject({
      path,
      reasons: [
        "codex-home has mode 755, not 700",
        "home/ is a symbolic link",
        "codex/ is owned by uid 0, not tarlatan's",
        "holds codex/config.toml, which the reviewer would load",
        "holds home/.agents, which the reviewer would load",
      ],
    })
  })

  it("refuses a missing, unreadable, uninspected or non-directory entry at each of the three", () => {
    expect(
      reasons(new CodexHomeReading({ ...good, root: new HomeAbsent() })),
    ).toEqual(["codex-home is missing"])
    expect(
      reasons(
        new CodexHomeReading({
          ...good,
          home: new HomeUnreadable({ reason: "EACCES" }),
        }),
      ),
    ).toEqual(["home/ is unreadable: EACCES"])
    expect(
      reasons(
        new CodexHomeReading({
          ...good,
          codex: new CodexEntryFound({ ...usable, directory: false }),
        }),
      ),
    ).toEqual(["codex/ is not a directory"])
    expect(
      reasons(
        new CodexHomeReading({ ...good, codex: new CodexEntryUnchecked() }),
      ),
    ).toEqual([
      "codex/ was not inspected, since the directory above it is not a real one",
    ])
  })

  it("refuses a narrower mode as well as a wider one", () => {
    expect(
      reasons(
        new CodexHomeReading({
          ...good,
          codex: new CodexEntryFound({ ...usable, mode: 0o500 }),
        }),
      ),
    ).toEqual(["codex/ has mode 500, not 700"])
  })

  it.each([
    { mode: 0o1700, shown: "1700" },
    { mode: 0o2700, shown: "2700" },
    { mode: 0o4700, shown: "4700" },
  ])(
    "refuses a directory at $shown, whose permission bits alone read 700",
    ({ mode, shown }) => {
      expect(
        reasons(
          new CodexHomeReading({
            ...good,
            home: new CodexEntryFound({ ...usable, mode }),
          }),
        ),
      ).toEqual([`home/ has mode ${shown}, not 700`])
    },
  )

  it.each([
    "codex/AGENTS.md",
    "codex/AGENTS.override.md",
    "codex/config.toml",
    "codex/skills",
    "home/.agents",
    "home/.codex",
  ])("refuses a home holding %s", (planted) => {
    expect(
      reasons(new CodexHomeReading({ ...good, planted: [planted] })),
    ).toEqual([`holds ${planted}, which the reviewer would load`])
  })

  it("refuses an entry that could not be inspected as uninspected, not as held, after the entries found", () => {
    const reading = new CodexHomeReading({
      ...good,
      planted: ["home/.codex"],
      uninspected: [
        new CodexEntryUninspected({
          entry: "codex/AGENTS.md",
          reason: "EACCES",
        }),
        new CodexEntryUninspected({ entry: "codex/skills", reason: "EACCES" }),
      ],
    })
    expect(reasons(reading)).toEqual([
      "holds home/.codex, which the reviewer would load",
      uninspectedReason("codex/AGENTS.md"),
      uninspectedReason("codex/skills"),
    ])
    expect(reasonsBeforeCreation(reading)).toEqual(reasons(reading))
  })
})

describe("judgeCodexHomeBeforeCreation", () => {
  it("passes a home whose only fault is a missing home/ or codex/", () => {
    const reading = new CodexHomeReading({
      ...good,
      home: new HomeAbsent(),
      codex: new HomeAbsent(),
      login: new HomeAbsent(),
    })
    expect(judgeCodexHomeBeforeCreation(path, reading, Option.none())).toEqual(
      Result.void,
    )
    expect(reasons(reading)).toEqual(["home/ is missing", "codex/ is missing"])
  })

  it("refuses what exists beside a missing subdirectory, so nothing is created", () => {
    const reading = new CodexHomeReading({
      ...good,
      home: new HomeAbsent(),
      codex: new CodexEntryFound({ ...usable, link: true, directory: false }),
      login: new CodexEntryUnchecked(),
    })
    expect(reasonsBeforeCreation(reading)).toEqual([
      "codex/ is a symbolic link",
    ])
  })

  it("refuses a missing codex-home, a forbidden entry and a special mode bit", () => {
    expect(
      reasonsBeforeCreation(
        new CodexHomeReading({ ...good, root: new HomeAbsent() }),
      ),
    ).toEqual(["codex-home is missing"])
    expect(
      reasonsBeforeCreation(
        new CodexHomeReading({
          ...good,
          home: new HomeAbsent(),
          planted: ["codex/skills"],
        }),
      ),
    ).toEqual(["holds codex/skills, which the reviewer would load"])
    expect(
      reasonsBeforeCreation(
        new CodexHomeReading({
          ...good,
          root: new CodexEntryFound({ ...usable, mode: 0o1700 }),
        }),
      ),
    ).toEqual(["codex-home has mode 1700, not 700"])
  })
})

describe("directoriesToCreate", () => {
  it("names each absent subdirectory, home first, and nothing that is there in whatever form", () => {
    expect(directoriesToCreate(new CodexHomeReading(good))).toEqual([])
    expect(
      directoriesToCreate(
        new CodexHomeReading({
          ...good,
          home: new HomeAbsent(),
          codex: new HomeAbsent(),
        }),
      ),
    ).toEqual(["home", Clients.Codex])
    expect(
      directoriesToCreate(
        new CodexHomeReading({ ...good, codex: new HomeAbsent() }),
      ),
    ).toEqual([Clients.Codex])
    expect(
      directoriesToCreate(
        new CodexHomeReading({
          ...good,
          home: new CodexEntryUnchecked(),
          codex: new HomeUnreadable({ reason: "EACCES" }),
        }),
      ),
    ).toEqual([])
  })
})

describe("loginPresent", () => {
  it("is true for a regular file that is not a link", () => {
    expect(loginPresent(new CodexEntryFound(file))).toBe(true)
  })

  it("is false for a missing login, a link, a directory, an unreadable or uninspected path", () => {
    expect(loginPresent(new HomeAbsent())).toBe(false)
    expect(
      loginPresent(
        new CodexEntryFound({ ...file, link: true, regular: false }),
      ),
    ).toBe(false)
    expect(
      loginPresent(
        new CodexEntryFound({ ...file, directory: true, regular: false }),
      ),
    ).toBe(false)
    expect(loginPresent(new HomeUnreadable({ reason: "EACCES" }))).toBe(false)
    expect(loginPresent(new CodexEntryUnchecked())).toBe(false)
  })

  it("is false for a FIFO, socket or device: an entry that is none of link, directory and regular file", () => {
    expect(loginPresent(new CodexEntryFound({ ...file, regular: false }))).toBe(
      false,
    )
  })

  it("is false for a regular file another path also names, which may be the owner's own login", () => {
    expect(loginPresent(new CodexEntryFound({ ...file, links: 2 }))).toBe(false)
  })
})

describe("requireVerifiedPin", () => {
  it("passes the pin the review profile was verified on", () => {
    expect(requireVerifiedPin("codex-cli 0.170.0")).toEqual(Result.void)
  })

  it("refuses any other pin, naming both versions", () => {
    const refused = Result.match(requireVerifiedPin("codex-cli 0.171.0"), {
      onSuccess: () => undefined,
      onFailure: (failure) => failure,
    })
    expect(refused).toBeInstanceOf(CodexPinUnverified)
    expect(refused).toMatchObject({
      configured: "codex-cli 0.171.0",
      verified: "codex-cli 0.170.0",
    })
    expect(Result.isFailure(requireVerifiedPin("codex-cli 0.170.0 "))).toBe(
      true,
    )
  })
})
