// Shared steps of the store-directory tests: private mode checks, fresh
// directories and a configuration naming them.
import { lstatSync } from "node:fs"
import {
  configOf,
  type Layout,
  writeConfig,
} from "./production-harness-layout.ts"

/** The permission bits of st_mode. */
const permissionBits = 0o777

/** The mode tarlatan creates a store directory with. */
export const privateMode = 0o700

/** The permission bits of the entry at `path`, without following a link. */
export const modeOf = (path: string) => lstatSync(path).mode & permissionBits

/**
 * A state and a ledger directory that do not exist yet, whose parent (the
 * layout's root) does.
 */
export const freshDirectories = (layout: Layout) => ({
  state: `${layout.root}/new-state`,
  ledger: `${layout.root}/new-ledger`,
})

/** Writes a configuration naming `state` and `ledger` and returns its path. */
export const configNaming = (layout: Layout, state: string, ledger: string) =>
  writeConfig(
    layout,
    configOf(layout, { stateDir: state, ledgerDir: ledger }),
    `${layout.root}/fresh.json`,
  )
