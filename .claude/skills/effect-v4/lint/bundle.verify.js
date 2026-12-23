// Bootstrap uses only native interfaces. The producer checks these bytes
// independently before importing this file or any other bundle module.
import { createHash } from "node:crypto"
import { lstatSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export const runtimeFiles = [
  "bundle.verify.js",
  "concat.rule.js",
  "eslint.rules.js",
  "recursion.adapter.js",
  "recursion.admission.js",
  "recursion.analyze.js",
  "recursion.audit-compare.js",
  "recursion.audit-engine.js",
  "recursion.audit-files.js",
  "recursion.audit.js",
  "recursion.authority.js",
  "recursion.boundaries.js",
  "recursion.callbacks.js",
  "recursion.construct.js",
  "recursion.dispatch.js",
  "recursion.graph.js",
  "recursion.model.js",
  "recursion.mutations.js",
  "recursion.receivers.js",
  "recursion.records.js",
  "recursion.resolve.js",
  "recursion.rule.js",
  "recursion.tags.js",
  "recursion.validation.js",
  "recursion.walk.js",
]

export const digest = bytes =>
  createHash("sha256").update(bytes).digest("hex")

// JSON.parse checks syntax. JSON strings followed by a colon are keys;
// track them within their containing object, including escaped spellings.
export const strictJson = text => {
  const parsed = JSON.parse(text)
  const stack = []
  const tokens = text.matchAll(/"(?:\\[\s\S]|[^"\\])*"\s*:?|[{}\[\]]/gu)
  for (const [token] of tokens) {
    if (token === "{") stack.push(new Set())
    else if (token === "[") stack.push(null)
    else if (token === "}" || token === "]") stack.pop()
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1))
      const keys = stack[stack.length - 1]
      if (!keys || keys.has(key)) throw new Error("duplicate-json-key: " + key)
      keys.add(key)
    }
  }
  return parsed
}

export const readJson = path => {
  const bytes = readFileSync(path)
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
    .decode(bytes)
  return strictJson(text)
}

const keys = (value, expected) =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === expected.length &&
  expected.every(name => Object.hasOwn(value, name))

const verifyInventory = directory => {
  const expected = new Set(["bundle.json", ...runtimeFiles])
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile()) {
      throw new Error("nonregular-bundle-entry: " + entry.name)
    }
    if (expected.delete(entry.name)) continue
    if (!entry.name.endsWith(".md")) {
      throw new Error("extra-bundle-file: " + entry.name)
    }
  }
  if (expected.size) {
    throw new Error("missing-bundle-file: " + [...expected].sort())
  }
}

const verifyManifest = value => {
  if (!keys(value, ["schemaVersion", "files"]) || value.schemaVersion !== 1 ||
      !Array.isArray(value.files) ||
      value.files.length !== runtimeFiles.length) {
    throw new Error("invalid-bundle-manifest")
  }
  for (const [index, entry] of value.files.entries()) {
    if (!keys(entry, ["path", "sha256"]) ||
        entry.path !== runtimeFiles[index] ||
        typeof entry.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/u.test(entry.sha256)) {
      throw new Error("invalid-bundle-entry: " + index)
    }
  }
}

export const verifyBundle = (
  directory = fileURLToPath(new URL(".", import.meta.url)),
) => {
  verifyInventory(directory)
  const manifestPath = join(directory, "bundle.json")
  const manifest = readJson(manifestPath)
  verifyManifest(manifest)
  for (const entry of manifest.files) {
    const path = join(directory, entry.path)
    if (!lstatSync(path).isFile() ||
        digest(readFileSync(path)) !== entry.sha256) {
      throw new Error("bundle-digest-mismatch: " + entry.path)
    }
  }
  return { manifestSha256: digest(readFileSync(manifestPath)),
    files: manifest.files }
}
