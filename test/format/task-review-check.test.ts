// `session open`'s check as stderr lines and `task status`'s rulings as
// text (dogfood-18 owner rulings 4 and 11): the review used or `no usable
// review`, the reviewed HEAD and the HEAD now only when they differ, each
// unsettled qualified id; and each task ruling with its digest, standing,
// settled ids and text, every line printable.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { TaskReviewChecked } from "../../src/domain/events.ts"
import { OpId, Revision, TaskRulingId } from "../../src/domain/ids.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"
import {
  TaskFilePresent,
  TaskStatusReport,
} from "../../src/domain/task-status.ts"
import { TaskRulingShown } from "../../src/domain/task-rulings.ts"
import { taskReviewCheckLines } from "../../src/format/task-review-check.ts"
import { renderTaskStatus } from "../../src/format/task-status.ts"

const headA = Revision.make("1".repeat(40))
const headB = Revision.make("2".repeat(40))
const digest = Sha256.make("a".repeat(64))

const check = (
  review: boolean,
  headNow: Revision,
  unsettled: ReadonlyArray<string>,
) =>
  new TaskReviewChecked({
    sessionId: SessionId.make("s-1"),
    taskPath: "/owner/task.md",
    taskSha256: digest,
    review: review
      ? Option.some({
          opId: OpId.make("op-2"),
          headRevision: headA,
          outcome: new ChangesRequested(),
        })
      : Option.none(),
    headNow,
    required: false,
    unsettled,
  })

describe("taskReviewCheckLines", () => {
  it(
    "names the review with its HEAD once when the HEADs agree, and each " +
      "unsettled id",
    () => {
      expect(
        taskReviewCheckLines(
          check(true, headA, ["op-2:F1", "op-2:F3"]),
          Option.some(Clients.Claude),
        ),
      ).toEqual([
        `task review: op-2 claude ChangesRequested at HEAD ${headA}`,
        "unsettled: op-2:F1",
        "unsettled: op-2:F3",
      ])
    },
  )

  it("adds the HEAD now when it differs from the reviewed one", () => {
    expect(
      taskReviewCheckLines(check(true, headB, []), Option.some(Clients.Codex)),
    ).toEqual([
      `task review: op-2 codex ChangesRequested at HEAD ${headA}`,
      `HEAD now: ${headB}`,
    ])
  })

  it("says no usable review when there is none", () => {
    expect(
      taskReviewCheckLines(check(false, headB, []), Option.none()),
    ).toEqual(["task review: no usable review"])
  })

  it("prints an unsettled id holding a line feed escaped, on one line", () => {
    expect(
      taskReviewCheckLines(
        check(true, headA, ["op-2:F\n1"]),
        Option.some(Clients.Claude),
      ),
    ).toContain("unsettled: op-2:F\\u{a}1")
  })
})

describe("task status's rulings", () => {
  const shown = (
    id: number,
    supersededBy: Option.Option<number>,
    settles: ReadonlyArray<string>,
    text: string,
  ) =>
    new TaskRulingShown({
      rulingId: TaskRulingId.make(`T${String(id)}`),
      taskSha256: digest,
      supersededBy: Option.map(supersededBy, (n) =>
        TaskRulingId.make(`T${String(n)}`),
      ),
      settles,
      text,
    })
  const report = (rulings: ReadonlyArray<TaskRulingShown>) =>
    new TaskStatusReport({
      taskPath: "/owner/task.md",
      now: new TaskFilePresent({ sha256: digest }),
      digests: [],
      rulings,
    })

  it("shows each ruling's digest, standing, settled ids and text", () => {
    const text = renderTaskStatus(
      report([
        shown(1, Option.some(2), [], "First."),
        shown(2, Option.none(), ["op-2:F1"], "Two\nlines."),
      ]),
    )
    expect(text).toContain(
      `ruling T1 digest ${digest} superseded by T2\n  settles: none\n  text: ` +
        `First.\n` +
        `ruling T2 digest ${digest} in force\n  settles: "op-2:F1"\n  text: ` +
        `Two\\u{a}lines.`,
    )
  })

  it(
    "prints each settled id as a JSON string that reads back to the id, " +
      "with no unsafe character",
    () => {
      const ids = [
        'op-2:F"1',
        "op-2:F\\1",
        "op-2:F\n1",
        "op-2:F\u001b1",
        "op-2:F\u007f1",
        "op-2:F‮1",
        "op-2:F 1",
        "op-2:F\u{e0001}1",
      ]
      const text = renderTaskStatus(
        report([shown(1, Option.none(), ids, "Text.")]),
      )
      const settlesLine = text
        .split("\n")
        .find((line) => line.startsWith("  settles: "))
      const listed = (settlesLine ?? "").slice("  settles: ".length)
      const parsed: unknown = JSON.parse(`[${listed}]`)
      expect(parsed).toEqual(ids)
      expect(listed).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u)
      expect(listed).toContain(
        String.raw`"op-2:F\"1", "op-2:F\\1", "op-2:F\n1", "op-2:F\u001b1", ` +
          String.raw`"op-2:F\u007f1"`,
      )
    },
  )

  it("says rulings: none when the path has none", () => {
    expect(renderTaskStatus(report([]))).toContain("\nrulings: none")
  })
})
