import { readFileSync, realpathSync } from "node:fs"
import { relative, sep } from "node:path"
import { admitInput, failedInventory } from "./recursion.adapter.js"
import { digest } from "./bundle.verify.js"
import { ruleOptions } from "./recursion.validation.js"

export const readSourceIdentity = file => {
  let bytes
  try { bytes = readFileSync(file) } catch {
    throw new Error("unreadable-source")
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw new Error("source-bom")
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    return { text, sha256: digest(bytes) }
  } catch {
    throw new Error("invalid-utf8")
  }
}

export const readSource = file => readSourceIdentity(file).text

const inspect = (context, options) => {
  let file = ""
  try {
    const absolute = realpathSync(context.physicalFilename)
    file = relative(options.projectRoot, absolute).split(sep).join("/")
    if (!file.startsWith(options.sourceRoot + "/") || !file.endsWith(".ts")) {
      return failedInventory(file, "source-scope", "unexpected physical file")
    }
    let text
    try { text = readSource(absolute) } catch (error) {
      return failedInventory(file, "invalid-source", String(error.message))
    }
    if (text !== context.sourceCode.text) {
      return failedInventory(file, "source-mismatch",
        "linter and physical source differ")
    }
    return admitInput(context.sourceCode.parserServices?.program,
      absolute, file, text, options.boundedRecursions, digest(text)).inventory
  } catch (error) {
    return failedInventory(file, "analysis-failure",
      String(error.message ?? error))
  }
}

export const recursionRule = {
  meta: {
    type: "problem",
    schema: [{
      type: "object",
      required: ["projectRoot", "sourceRoot", "boundedRecursions"],
      additionalProperties: false,
      properties: {
        projectRoot: { type: "string", minLength: 1 },
        sourceRoot: { type: "string", minLength: 1 },
        boundedRecursions: { type: "array" },
      },
    }],
    messages: { diagnostic: "{{diagnostic}}" },
  },
  create(context) {
    const options = ruleOptions(context.options[0])
    return {
      "Program:exit"() {
        const result = inspect(context, options)
        for (const diagnostic of result.diagnostics) {
          context.report({
            loc: {
              start: { line: diagnostic.line, column: diagnostic.column - 1 },
              end: context.sourceCode.getLocFromIndex(diagnostic.site.end) },
            messageId: "diagnostic",
            data: { diagnostic: JSON.stringify(diagnostic) },
          })
        }
      },
    }
  },
}
