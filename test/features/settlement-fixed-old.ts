// The fixed histories of facts 6 and 7 from before 0.3.0 (dogfood-56;
// coordinator ruling R15, review my95ox2f-f12lh8 F2). Review 2 is handed X,
// an edit nobody logged, as releases before 0.3.0 let a session do; today's
// commands refuse that launch with `Drift`, so these are the one exception
// to the check that the commands can write every fixed history
// (change-lists-fixed.test.ts). Their names start with
// {@link oldLogPrefix}. Change k is op-c<k>.
import { Success } from "../../src/domain/outcomes.ts"
import { changeOpId, loggedChange } from "./line-changes.ts"
import { backUpOn, toAttempt } from "./line-requests.ts"
import {
  implemented,
  reviewOn,
  settlingChange,
  trees,
} from "./settlement-cases.ts"
import type { FixedHistory } from "./settlement-fixed.ts"

const { e1, b, x } = trees

/** What the name of every history of this module starts with. */
export const oldLogPrefix = "before 0.3.0"

/** Review 2 handed X, an edit nobody logged; change 1 settles F1 on B. */
const unlogged = [
  ...implemented,
  ...reviewOn(2, 1, x),
  ...settlingChange(1, e1, b, 2),
]

/** Then change 2 goes from B to X, the tree review 2 was handed. */
const toRaised = [...unlogged, ...loggedChange(2, b, x)]

/** The histories of this module (see the module comment). */
export const oldLogHistories: ReadonlyArray<FixedHistory> = [
  {
    name: oldLogPrefix,
    events: unlogged,
    list: [changeOpId(1)],
    current: b,
  },
  {
    name: `${oldLogPrefix}: a back-up to a tree with no list`,
    events: [...unlogged, ...backUpOn(toAttempt(2), x)],
    list: [],
    current: x,
  },
  {
    name: `${oldLogPrefix}: a change to the raised tree`,
    events: toRaised,
    list: [changeOpId(1), changeOpId(2)],
    current: x,
  },
  {
    name: `${oldLogPrefix}: the raised tree, reviewed`,
    events: [...toRaised, ...reviewOn(3, 2, x, new Success())],
    list: [changeOpId(1), changeOpId(2)],
    current: x,
  },
]

/** Whether `history` is one of this module's, which the commands refuse. */
export const isOldLog = (history: FixedHistory) =>
  history.name.startsWith(oldLogPrefix)
