// Task rulings' decisions (dogfood-18 owner rulings 1, 2, 4 and 11): the
// rulings of a path, counted with letter case folded and never across
// paths; the next id, which counts superseded rulings too; the rulings in
// force; `--supersedes` judged within the path; the settled ids each
// recorded once; the copies `session open` makes; and the rulings as
// `task status` shows them, in numeric id order.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result } from "effect"
import { OpId, RulingId, TaskRulingId } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  TaskRulingSupersededAlready,
  TaskRulingUnknown,
} from "../../src/domain/task-rulings.ts"
import {
  copiedRulings,
  nextTaskRulingId,
  rulingsInForce,
  rulingsShown,
  settledIds,
  supersedesAllowed,
  taskRulingsOfPath,
} from "../../src/features/task-rulings.ts"
import {
  digestA,
  digestB,
  otherPath,
  ruling,
  taskPath,
  taskPathUpper,
} from "./task-ruling-fixtures.ts"

const t = (n: number) => TaskRulingId.make(`T${String(n)}`)
const settled = (op: string, findingId: string) => ({
  reviewOpId: OpId.make(op),
  findingId,
})

describe("taskRulingsOfPath and nextTaskRulingId", () => {
  it("counts per path, with letter case folded, never across paths", () => {
    const log = [
      ruling({ id: 1 }),
      ruling({ id: 1, path: otherPath }),
      ruling({ id: 2, path: taskPathUpper }),
    ]
    expect(
      Arr.map(taskRulingsOfPath(log, taskPath), (each) => each.taskPath),
    ).toEqual([taskPath, taskPathUpper])
    expect(nextTaskRulingId(taskRulingsOfPath(log, taskPath))).toBe(t(3))
    expect(nextTaskRulingId(taskRulingsOfPath(log, otherPath))).toBe(t(2))
    expect(nextTaskRulingId(taskRulingsOfPath([], taskPath))).toBe(t(1))
  })

  it("counts superseded rulings, so an id is never reused", () => {
    const log = [ruling({ id: 1 }), ruling({ id: 2, supersedes: 1 })]
    expect(Arr.length(rulingsInForce(log))).toBe(1)
    expect(nextTaskRulingId(taskRulingsOfPath(log, taskPath))).toBe(t(3))
  })
})

describe("supersedesAllowed", () => {
  const log = [
    ruling({ id: 1 }),
    ruling({ id: 2, supersedes: 1 }),
    ruling({ id: 1, path: otherPath }),
  ]
  const ofPath = taskRulingsOfPath(log, taskPath)

  it("allows a ruling of the path in force, and no supersedes at all", () => {
    expect(supersedesAllowed(ofPath, taskPath, Option.some(t(2)))).toEqual(
      Result.void,
    )
    expect(supersedesAllowed(ofPath, taskPath, Option.none())).toEqual(
      Result.void,
    )
  })

  it(
    "refuses a ruling already superseded, naming the one that superseded " +
      "it",
    () => {
      expect(supersedesAllowed(ofPath, taskPath, Option.some(t(1)))).toEqual(
        Result.fail(
          new TaskRulingSupersededAlready({
            taskPath,
            rulingId: t(1),
            supersededBy: t(2),
          }),
        ),
      )
    },
  )

  it(
    "refuses an id that does not exist, and one that exists only for " +
      "another path",
    () => {
      expect(supersedesAllowed(ofPath, taskPath, Option.some(t(9)))).toEqual(
        Result.fail(new TaskRulingUnknown({ taskPath, rulingId: t(9) })),
      )
      const onlyOther = taskRulingsOfPath(
        [ruling({ id: 1, path: otherPath })],
        taskPath,
      )
      expect(supersedesAllowed(onlyOther, taskPath, Option.some(t(1)))).toEqual(
        Result.fail(new TaskRulingUnknown({ taskPath, rulingId: t(1) })),
      )
    },
  )
})

describe("settledIds", () => {
  it("records each qualified id once, at its first position", () => {
    expect(
      settledIds([
        settled("op-1", "F2"),
        settled("op-1", "F1"),
        settled("op-1", "F2"),
      ]),
    ).toEqual(["op-1:F2", "op-1:F1"])
  })

  it(
    "keeps the same bare id of two reviews as two ids, and a finding id " +
      "holding a colon whole",
    () => {
      expect(
        settledIds([
          settled("op-1", "F1"),
          settled("op-2", "F1"),
          settled("op-2", "R2:F1"),
        ]),
      ).toEqual(["op-1:F1", "op-2:F1", "op-2:R2:F1"])
    },
  )
})

describe("copiedRulings", () => {
  it(
    "copies the rulings in force as R1..Rn with each source's spelling, " +
      "id and digest, and no supersedes",
    () => {
      const log = [
        ruling({ id: 1 }),
        ruling({ id: 2, supersedes: 1, digest: digestA, text: "Second." }),
        ruling({ id: 3, path: taskPathUpper, digest: digestB, text: "Third." }),
      ]
      const sessionId = SessionId.make("s-1")
      const copies = copiedRulings(
        rulingsInForce(taskRulingsOfPath(log, taskPath)),
        sessionId,
      )
      expect(
        Arr.map(copies, (copy) => [
          copy.rulingId,
          copy.text,
          copy.supersedes,
          copy.fromTaskRuling,
        ]),
      ).toEqual([
        [
          RulingId.make("R1"),
          "Second.",
          Option.none(),
          Option.some({ taskPath, rulingId: t(2), taskSha256: digestA }),
        ],
        [
          RulingId.make("R2"),
          "Third.",
          Option.none(),
          Option.some({
            taskPath: taskPathUpper,
            rulingId: t(3),
            taskSha256: digestB,
          }),
        ],
      ])
    },
  )
})

describe("rulingsShown", () => {
  it(
    "shows every ruling in numeric id order with its digest, standing, " +
      "settled ids and text",
    () => {
      const ten = Arr.map(Arr.range(1, 10), (id) =>
        ruling({ id, digest: id === 10 ? digestB : digestA }),
      )
      const log = [
        ...Arr.take(ten, 1),
        ruling({ id: 2, supersedes: 1, settles: ["op-1:F1"] }),
        ...Arr.drop(ten, 2),
      ]
      const shown = rulingsShown(Arr.reverse(taskRulingsOfPath(log, taskPath)))
      expect(Arr.map(shown, (each) => each.rulingId)).toEqual(
        Arr.map(Arr.range(1, 10), t),
      )
      expect(
        Arr.map(Arr.take(shown, 2), (each) => [
          each.supersededBy,
          each.settles,
        ]),
      ).toEqual([
        [Option.some(t(2)), []],
        [Option.none(), ["op-1:F1"]],
      ])
      expect(
        Arr.map(Arr.drop(shown, 8), (each) => [each.rulingId, each.taskSha256]),
      ).toEqual([
        [t(9), digestA],
        [t(10), digestB],
      ])
    },
  )
})
