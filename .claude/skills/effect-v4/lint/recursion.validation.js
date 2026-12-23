import {
  decodeApprovals, exactKeys, record, validPath,
} from "./recursion.records.js"

export { exactKeys, record, validPath }

/** @param {unknown} value */
export const requireSourceRoot = value => {
  if (!validPath(value)) throw new TypeError("invalid-source-root")
  return value
}

/** @param {unknown} value */
export const requireApprovals = decodeApprovals

/** @param {unknown} value */
export const approvalManifest = value => {
  if (!record(value) ||
      !exactKeys(value, ["schemaVersion", "boundedRecursions"]) ||
      value.schemaVersion !== 1) {
    throw new TypeError("invalid-approvals-manifest")
  }
  return requireApprovals(value.boundedRecursions)
}

/** @typedef {{projectRoot: string, sourceRoot: string,
 * boundedRecursions: import("./recursion.records.js").Approval[]}}
 * Options */

/** @param {unknown} value @returns {Options} */
export const ruleOptions = value => {
  if (!record(value) || !exactKeys(value,
    ["projectRoot", "sourceRoot", "boundedRecursions"]) ||
    typeof value.projectRoot !== "string" || !value.projectRoot.length) {
    throw new TypeError("invalid-rule-options")
  }
  return { projectRoot: value.projectRoot,
    sourceRoot: requireSourceRoot(value.sourceRoot),
    boundedRecursions: requireApprovals(value.boundedRecursions) }
}

const singleFlags = ["--root", "--source-root", "--approvals", "--min-files"]

/** @param {string[]} argumentsList */
const collectFlags = argumentsList => {
  /** @type {Map<string, string>} */
  const single = new Map()
  /** @type {Set<string>} */
  const expected = new Set()
  for (let index = 0; index < argumentsList.length; index += 2) {
    const name = argumentsList[index]
    const value = argumentsList[index + 1]
    if (!name || !value || value.startsWith("--")) {
      throw new TypeError("missing-flag-value")
    }
    if (name === "--expect-file") {
      if (!validPath(value) || !value.endsWith(".ts") || expected.has(value)) {
        throw new TypeError("invalid-expect-file")
      }
      expected.add(value)
    } else {
      if (!singleFlags.includes(name) || single.has(name)) {
        throw new TypeError("unknown-or-duplicate-flag")
      }
      single.set(name, value)
    }
  }
  return { single, expected }
}

/** @param {string[]} argumentsList */
export const parseFlags = argumentsList => {
  const { single, expected } = collectFlags(argumentsList)
  const root = single.get("--root")
  const approvals = single.get("--approvals")
  const minimum = single.get("--min-files")
  const sourceRoot = requireSourceRoot(single.get("--source-root"))
  if (!root || !approvals || !minimum || !expected.size) {
    throw new TypeError("missing-required-flag")
  }
  const minFiles = Number(minimum)
  if (!/^[1-9][0-9]*$/u.test(minimum) || !Number.isSafeInteger(minFiles)) {
    throw new TypeError("invalid-min-files")
  }
  return { root, approvals, sourceRoot, minFiles,
    expected: [...expected].sort() }
}
