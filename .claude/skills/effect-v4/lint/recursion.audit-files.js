import { lstatSync, readdirSync, realpathSync } from "node:fs"
import { isAbsolute, join, relative, sep } from "node:path"
import { readJson } from "./bundle.verify.js"
import { approvalManifest } from "./recursion.validation.js"

export const relativeFile = (root, file) =>
  relative(root, file).split(sep).join("/")

class InventoryFailure extends Error {
  constructor(file, reason) {
    super(reason + ": " + file)
    this.file = file
  }
}

const inside = (root, file) => {
  const name = relative(root, file)
  return name !== ".." && !name.startsWith(".." + sep) && !isAbsolute(name)
}

export const auditInputs = flags => {
  const root = realpathSync(flags.root)
  if (!lstatSync(root).isDirectory()) throw new Error("invalid-project-root")
  const approvals = realpathSync(flags.approvals)
  if (inside(root, approvals)) throw new Error("approvals-inside-project")
  if (!lstatSync(approvals).isFile()) throw new Error("invalid-approvals-file")
  const records = approvalManifest(readApprovals(approvals))
  return { ...flags, root, approvals, records }
}

const readApprovals = path => {
  try {
    return readJson(path)
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new Error("invalid-approvals-json")
    }
    throw error
  }
}

const canonicalSource = (root, sourceRoot) => {
  let directory = root
  for (const segment of sourceRoot.split("/")) {
    directory = join(directory, segment)
    let entry
    try { entry = lstatSync(directory) } catch {
      throw new InventoryFailure(relativeFile(root, directory),
        "unreadable-source-root")
    }
    if (!entry.isDirectory()) {
      throw new InventoryFailure(relativeFile(root, directory),
        "nonregular-source-root")
    }
  }
  if (realpathSync(directory) !== directory) {
    throw new Error("noncanonical-source-root")
  }
  return directory
}

export const enumerate = (root, sourceRoot) => {
  const work = [canonicalSource(root, sourceRoot)]
  const scanned = []
  const unscanned = []
  while (work.length) {
    const directory = work.pop()
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      const file = relativeFile(root, path)
      if (entry.isDirectory()) work.push(path)
      else if (!entry.isFile()) {
        throw new InventoryFailure(file, "nonregular-source-entry")
      }
      else if (file.endsWith(".ts")) scanned.push(file)
      else unscanned.push(file)
    }
  }
  return { scanned: scanned.sort(), unscanned: unscanned.sort() }
}
