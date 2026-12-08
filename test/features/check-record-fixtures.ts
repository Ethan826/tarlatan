// Shared values of the check Features tests (dogfood-26): two trees, a
// check's intent on a tree, a check record with what the test gives it, an
// end, a holder, a launcher and a waiver.
import { Option } from "effect"
import { type CheckOutcome, Exited } from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { LauncherRecorded } from "../../src/domain/launcher.ts"
import { SessionId } from "../../src/domain/session.ts"
import type { CheckRecord } from "../../src/features/check-record.ts"

/** The session of every fixture here. */
export const session = SessionId.make("s-1")

/** One tree. */
export const treeA = Revision.make("a".repeat(40))

/** Another tree. */
export const treeB = Revision.make("b".repeat(40))

/** A check of `tree` as `opId`, with a setup and one command. */
export const intendedOn = (opId: string, tree: Revision) =>
  new CheckIntended({
    sessionId: session,
    opId: OpId.make(opId),
    tree,
    setup: Option.some({ argv: ["true"], timeoutSeconds: 5 }),
    commands: [
      {
        name: "test",
        argv: ["bun", "run", "test"],
        timeoutSeconds: 60,
        stopOnFailure: false,
      },
    ],
    again: false,
  })

/** A record of `intended` with nothing recorded but what `parts` give. */
export const recordOf = (
  intended: CheckIntended,
  parts: Partial<Omit<CheckRecord, "intended">> = {},
): CheckRecord => ({
  intended,
  launcher: Option.none(),
  started: Option.none(),
  entries: [],
  ended: Option.none(),
  ...parts,
})

/** The end of check `opId` with `outcome`. */
export const endOf = (opId: string, outcome: CheckOutcome) =>
  Option.some(new CheckEnded({ opId: OpId.make(opId), outcome }))

/** The holder of entry `index` of check `opId`, pid 700, started at 1000. */
export const holderOf = (opId: string, index: number) =>
  Option.some(
    new CheckCommandStarted({
      opId: OpId.make(opId),
      index,
      holderPid: 700,
      holderStart: Option.some(1000),
    }),
  )

/** The launcher of check `opId`, pid 600, started at 990. */
export const launcherOf = (opId: string) =>
  Option.some(
    new LauncherRecorded({
      opId: OpId.make(opId),
      pid: 600,
      startedAt: Option.some(990),
    }),
  )

/** The record of check `opId`'s entry 1, the command, which exited 0. */
export const passedEntry = (opId: string) =>
  new CheckCommandRecorded({
    opId: OpId.make(opId),
    index: 1,
    name: "test",
    argv: ["bun", "run", "test"],
    ending: new Exited({ code: 0 }),
    durationMs: 1500,
    outputFile: Option.none(),
    outputDigest: Option.none(),
  })

/** A waiver of `tree` as `opId`. */
export const waivedOn = (opId: string, tree: Revision) =>
  new CheckWaived({
    sessionId: session,
    opId: OpId.make(opId),
    tree,
    note: "the toolchain is down",
  })

/** A listed process: pid, group, start and state, `S` unless given. */
export const row = (
  pid: number,
  pgid: number,
  startedAt: number,
  state = "S",
) => ({ pid, pgid, startedAt, state })
