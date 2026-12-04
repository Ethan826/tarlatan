// The Codex home checks: `directoriesToCreate` names each absent directory,
// `loginPresent` accepts a regular file only, `requireVerifiedPin` needs a pin.
import { describe, it, expect } from "@effect/vitest"
import {
  directoriesToCreate,
  loginPresent,
  requireVerifiedPin,
} from "../../src/features/codex-home.ts"
import {
  CodexHomeReading,
  CodexEntryUnchecked,
  CodexEntryFound,
} from "../../src/domain/codex-home.ts"
import { HomeAbsent, HomeUnreadable } from "../../src/domain/git-home.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Result } from "effect"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { file, good } from "./codex-home-fixtures.ts"

describe("directoriesToCreate", () => {
  it(
    "names each absent subdirectory, home first, and nothing that is " +
      "there in whatever form",
    () => {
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
    },
  )
})

describe("loginPresent", () => {
  it("is true for a regular file that is not a link", () => {
    expect(loginPresent(new CodexEntryFound(file))).toBe(true)
  })

  it(
    "is false for a missing login, a link, a directory, an unreadable or " +
      "uninspected path",
    () => {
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
    },
  )

  it(
    "is false for a FIFO, socket or device: an entry that is none of " +
      "link, directory and regular file",
    () => {
      expect(
        loginPresent(new CodexEntryFound({ ...file, regular: false })),
      ).toBe(false)
    },
  )

  it(
    "is false for a regular file another path also names, which may be " +
      "the owner's own login",
    () => {
      expect(loginPresent(new CodexEntryFound({ ...file, links: 2 }))).toBe(
        false,
      )
    },
  )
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
