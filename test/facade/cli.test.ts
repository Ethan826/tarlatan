// The CLI's argument parsing (plan "Slice A1" and "Slice A2", facade):
// the commands of both slices, each mapped to one Program call. Parsing
// only; nothing runs, and the facade decides nothing: `--attest` is read
// as given and Program refuses a handoff without it.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { GrantId, OpId, TrancheId } from "../../src/domain/ids.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import {
  CloseSession,
  CreateWorktree,
  EndStep,
  FinishSession,
  OpenSession,
  parseArguments,
  RejectHandoff,
  RunCorrect,
  RunImplement,
  RunReview,
  ShowNext,
  ShowStatus,
  usage,
} from "../../src/facade/cli-arguments.ts"
import { config, refused } from "./cli-fixtures.ts"

const grantHint = new RegExp(
  /status, step-ended <opId> --grant <grantId>,/.source +
    / then session close --interrupted/.source,
)

const parsed = (...words: ReadonlyArray<string>) =>
  Result.getOrUndefined(parseArguments([...config, ...words]))

describe("parseArguments", () => {
  it("parses worktree create", () => {
    expect(parsed("worktree", "create")).toEqual({
      configPath: "/etc/tarlatan.json",
      command: new CreateWorktree(),
    })
  })

  it("parses session open with its tranche and task, in either order", () => {
    const expected = new OpenSession({
      tranche: TrancheId.make("t-1"),
      taskFile: "/tasks/a.md",
    })
    expect(
      parsed("session", "open", "--tranche", "t-1", "--task", "/tasks/a.md")
        ?.command,
    ).toEqual(expected)
    expect(
      parsed("session", "open", "--task", "/tasks/a.md", "--tranche", "t-1")
        ?.command,
    ).toEqual(expected)
  })

  it("parses implement with and without --waive", () => {
    expect(parsed("implement")?.command).toEqual(
      new RunImplement({ waive: false, follow: false }),
    )
    expect(parsed("implement", "--waive")?.command).toEqual(
      new RunImplement({ waive: true, follow: false }),
    )
  })

  it("parses status", () => {
    expect(parsed("status")?.command).toEqual(new ShowStatus())
  })

  it(
    "parses next with and without --json, and refuses --json with any other " +
      "command",
    () => {
      expect(parsed("next")?.command).toEqual(new ShowNext({ json: false }))
      expect(parsed("next", "--json")?.command).toEqual(
        new ShowNext({ json: true }),
      )
      refused(...config, "next", "--json", "--json")
      refused(...config, "next", "--verbose")
      refused(...config, "status", "--json")
      refused(...config, "implement", "--json")
      refused(...config, "--json", "next")
    },
  )

  it("parses step-ended with its grant", () => {
    expect(parsed("step-ended", "op-1", "--grant", "g-1")?.command).toEqual(
      new EndStep({ opId: OpId.make("op-1"), grantId: GrantId.make("g-1") }),
    )
  })

  it(
    "parses session close --abandoned and --interrupted, with or without a " +
      "note",
    () => {
      expect(parsed("session", "close", "--abandoned")?.command).toEqual(
        new CloseSession({ how: CloseKinds.Abandoned, note: "" }),
      )
      expect(
        parsed("session", "close", "--interrupted", "--note", "ran long")
          ?.command,
      ).toEqual(
        new CloseSession({ how: CloseKinds.Interrupted, note: "ran long" }),
      )
    },
  )

  it("requires --config <path> first", () => {
    refused("status")
    refused("--config")
    refused("status", "--config", "/etc/tarlatan.json")
  })

  it("parses review with or without --waive and --attest", () => {
    expect(parsed("review", "--attest")?.command).toEqual(
      new RunReview({ waive: false, attest: true, follow: false }),
    )
    expect(parsed("review", "--waive", "--attest")?.command).toEqual(
      new RunReview({ waive: true, attest: true, follow: false }),
    )
    expect(parsed("review")?.command).toEqual(
      new RunReview({ waive: false, attest: false, follow: false }),
    )
  })

  it("parses correct with its findings file, --waive and --attest", () => {
    expect(
      parsed("correct", "--findings", "/f.md", "--attest")?.command,
    ).toEqual(
      new RunCorrect({
        findingsFile: "/f.md",
        waive: false,
        attest: true,
        follow: false,
      }),
    )
    expect(
      parsed("correct", "--waive", "--attest", "--findings", "/f.md")?.command,
    ).toEqual(
      new RunCorrect({
        findingsFile: "/f.md",
        waive: true,
        attest: true,
        follow: false,
      }),
    )
    expect(parsed("correct", "--findings", "/f.md")?.command).toEqual(
      new RunCorrect({
        findingsFile: "/f.md",
        waive: false,
        attest: false,
        follow: false,
      }),
    )
  })

  it("parses reject with or without a note", () => {
    expect(parsed("reject")?.command).toEqual(new RejectHandoff({ note: "" }))
    expect(parsed("reject", "--note", "wrong file")?.command).toEqual(
      new RejectHandoff({ note: "wrong file" }),
    )
  })

  it("parses session close --finished with --attest and a note", () => {
    expect(
      parsed("session", "close", "--finished", "--attest")?.command,
    ).toEqual(new FinishSession({ note: "", attest: true }))
    expect(
      parsed("session", "close", "--attest", "--finished", "--note", "done")
        ?.command,
    ).toEqual(new FinishSession({ note: "done", attest: true }))
    expect(parsed("session", "close", "--finished")?.command).toEqual(
      new FinishSession({ note: "", attest: false }),
    )
  })
})

describe("usage", () => {
  it(
    "states the owner's rule for a launch that does not return after its " +
      "client exits",
    () => {
      expect(usage).toMatch(/interrupt tarlatan/)
      expect(usage).toMatch(grantHint)
      expect(usage).toMatch(/tarlatan never signals/)
    },
  )

  it("names ruling add and overrule with their flags", () => {
    expect(usage).toContain(
      "ruling add --text <text> [--supersedes <rulingId>]",
    )
    expect(usage).toContain(
      "overrule [<reviewOpId>:]<findingId> --note <reason>",
    )
  })

  it("names change with its settlements (review my95ox2f-f12lh8 F6)", () => {
    expect(usage).toContain(
      "change --by owner|coordinator --note <reason> " +
        "[--settles <reviewOpId>:<findingId>]... [--evidence <text>] |",
    )
  })

  it("names rounds grant and the unconverged close", () => {
    expect(usage).toContain("rounds grant <n> --note <reason>")
    expect(usage).toContain(
      "session close --abandoned|--interrupted|--unconverged [--note <text>]",
    )
  })
})
