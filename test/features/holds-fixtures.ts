// Shared events of the hold tests: each kind of hold, its creation and release,
// and the revision and head they carry.
import { Revision, TrancheId, LedgerSeq, OpId } from "../../src/domain/ids.ts"
import {
  type LoggedEvent,
  LogPosition,
  HoldCreated,
} from "../../src/domain/events.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { Array as Arr, Option } from "effect"
import { holdsOf } from "../../src/features/holds.ts"
import {
  Approval,
  Quota,
  Uncertain,
  Failure,
  Drift,
  Protected,
} from "../../src/domain/holds.ts"
import { Windows } from "../../src/domain/window.ts"
import { Clients } from "../../src/domain/clients.ts"
import { stamp } from "./fixtures.ts"
import { MaxTurns } from "../../src/domain/outcomes.ts"

export const rev = Revision.make("a".repeat(40))

export const head = Revision.make("b".repeat(40))

const logged = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<LoggedEvent> =>
  Arr.map(events, (event, i) => ({ position: LogPosition.make(i + 1), event }))

export const held = (events: ReadonlyArray<ProjectEvent>) =>
  holdsOf(logged(events))

export const approval = new Approval({
  tranche: TrancheId.make("t-1"),
  revision: rev,
})

export const quota = (
  windows = [Windows.FiveHour],
  heldMicros: Option.Option<number> = Option.some(100),
) =>
  new Quota({
    provider: Clients.Claude,
    windows,
    heldMono: Option.map(heldMicros, (m) => stamp(m)),
    ledgerSeq: LedgerSeq.make(5),
  })

export const uncertain = new Uncertain({ opId: OpId.make("op-1") })

export const failure = new Failure({
  opId: OpId.make("op-1"),
  outcome: new MaxTurns(),
})

export const drift = (worktree: "supervisor" | "review") =>
  new Drift({ worktree, expected: rev, head, dirty: false })

export const protectedHold = new Protected({ paths: [".git/config"] })

export const create = (
  hold: ConstructorParameters<typeof HoldCreated>[0]["hold"],
) => new HoldCreated({ hold })
