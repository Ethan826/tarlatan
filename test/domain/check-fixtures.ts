// Shared events of the check tests (dogfood-26): one check's intent, its
// launcher record, a started command, its record, its end, and a waiver,
// each with every optional field present, as check-events.json holds them.
import { Option } from "effect"
import { Exited, Failed } from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { LauncherRecorded } from "../../src/domain/launcher.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"

/** The session of every fixture here. */
export const checkSession = SessionId.make("s-1")

/** The check's operation. */
export const checkOpId = OpId.make("op-9")

/** The tree the check exported. */
export const checkedTree = Revision.make("b".repeat(40))

/** A check with a setup and two commands, the second stopping on failure. */
export const checkIntended = new CheckIntended({
  sessionId: checkSession,
  opId: checkOpId,
  tree: checkedTree,
  setup: Option.some({
    argv: ["cp", "-cR", "/deps/node_modules", "."],
    timeoutSeconds: 300,
  }),
  commands: [
    {
      name: "docs",
      argv: ["bun", "run", "docs"],
      timeoutSeconds: 600,
      stopOnFailure: false,
    },
    {
      name: "check",
      argv: ["bun", "run", "check"],
      timeoutSeconds: 900,
      stopOnFailure: true,
    },
  ],
  again: false,
})

/** The check's launcher, `tl` itself. */
export const checkLauncher = new LauncherRecorded({
  opId: checkOpId,
  pid: 4242,
  startedAt: Option.some(1796289302),
})

/** The holder of the check's second entry, the `docs` command. */
export const commandStarted = new CheckCommandStarted({
  opId: checkOpId,
  index: 1,
  holderPid: 5151,
  holderStart: Option.some(1796289400),
})

/** The `docs` command's record: it exited 1. */
export const commandRecorded = new CheckCommandRecorded({
  opId: checkOpId,
  index: 1,
  name: "docs",
  argv: ["bun", "run", "docs"],
  ending: new Exited({ code: 1 }),
  durationMs: 61250,
  outputFile: Option.some("/state/s-1.op-9.check.1.output"),
  outputDigest: Option.some(Sha256.make("d".repeat(64))),
})

/** The check's end. */
export const checkEnded = new CheckEnded({
  opId: checkOpId,
  outcome: new Failed(),
})

/** A waiver of the same tree. */
export const checkWaived = new CheckWaived({
  sessionId: checkSession,
  opId: OpId.make("op-10"),
  tree: checkedTree,
  note: "the toolchain is broken on this machine",
})
