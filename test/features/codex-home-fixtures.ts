// Shared values of the Codex home tests: a usable home reading, a file entry
// and a good login.
import { CodexEntryFound } from "../../src/domain/codex-home.ts"

/**
 * A private directory of tarlatan's user, which the Codex home allows whatever
 * it holds.
 */
export const usable = {
  link: false,
  directory: true,
  regular: false,
  mode: 0o700,
  links: 2,
  ownerUid: 501,
  userUid: 501,
}

/**
 * A regular file of tarlatan's user: the login as the owner's one-time login
 * leaves it.
 */
export const file = {
  ...usable,
  directory: false,
  regular: true,
  mode: 0o600,
  links: 1,
}

/**
 * A reading whose three directories are usable, with the login and no forbidden
 * entry.
 */
export const good = {
  root: new CodexEntryFound(usable),
  home: new CodexEntryFound(usable),
  codex: new CodexEntryFound(usable),
  login: new CodexEntryFound(file),
  planted: [],
  uninspected: [],
}
