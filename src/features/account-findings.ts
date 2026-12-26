// The account with its section "Findings" (dogfood-53, rulings 5 and 6):
// the ledger's entries added to the account as the justification left it,
// every other field kept. A review whose findings cannot be known leaves
// the account incomplete, as an unreadable handoff does; nothing else in
// the ledger changes whether it is complete. Pure and total.
import { Array as Arr, Schema } from "effect"
import { type LedgerEntry, LedgerUnreadable } from "../domain/account-ledger.ts"
import type { Account } from "../domain/account.ts"
import { accountWith } from "./account-rebuilt.ts"

/** `account` with `entries`, incomplete when any review is unreadable. */
export const withFindings = (
  account: Account,
  entries: ReadonlyArray<LedgerEntry>,
): Account =>
  accountWith(account, {
    findings: entries,
    complete:
      account.complete && !Arr.some(entries, Schema.is(LedgerUnreadable)),
  })
