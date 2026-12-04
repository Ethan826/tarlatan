import { Option } from "effect"
import {
  AddRuling,
  Overrule,
  SessionClose,
  CloseKinds,
} from "../../src/domain/session.ts"
import { rulingId, recorded, overruled } from "./rulings-fixtures.ts"
import { changesAsked } from "./command-fixtures.ts"

export const addRuling = (supersedes: Option.Option<number> = Option.none()) =>
  new AddRuling({ supersedes: Option.map(supersedes, rulingId) })

export const overrule = (findingId: string) =>
  new Overrule({ findingId, reviewOpId: Option.none() })

export const closeFinished = new SessionClose({ how: CloseKinds.Finished })

export const twoFindings = [...changesAsked, recorded(2, ["F1", "F2"])]

export const oneOverruled = [...twoFindings, ...overruled(2, "F1", 1)]

export const bothOverruled = [...oneOverruled, ...overruled(2, "F2", 2)]
