import ts from "typescript"
import { callable, span } from "./recursion.model.js"
import { spanKey, validDepth, validReason } from "./recursion.records.js"

/** @typedef {import("./recursion.graph.js").Span} Span */
/** @typedef {import("./recursion.model.js").Failure} Failure */
/** @typedef {{site: Span, depth: number, reason: string}} Tag */
/** @typedef {{site: Span, tag?: Tag}} AttachedTag */
/** @typedef {{site: Span, text: string, ownLine: boolean,
 * continuation: boolean}} Candidate */

/** @param {ts.Node} node */
const initializerCallable = node =>
  (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && callable(node)

/** @param {ts.Node} node @returns {ts.Node | undefined} */
const approvable = node => {
  if (ts.isFunctionDeclaration(node) && callable(node)) return node
  if ((ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)) &&
      ts.isClassLike(node.parent) && callable(node)) return node
  if (ts.isPropertyDeclaration(node) && ts.isClassLike(node.parent) &&
      node.initializer && initializerCallable(node.initializer)) {
    return node.initializer
  }
  if (ts.isVariableStatement(node)) {
    const list = node.declarationList
    const declaration = list.declarations[0]
    if ((list.flags & ts.NodeFlags.Const) && list.declarations.length === 1 &&
        declaration?.initializer &&
        initializerCallable(declaration.initializer)) {
      return declaration.initializer
    }
  }
}

/** @param {string} text @param {number} position */
const precedingEnd = (text, position) => {
  let end = position
  while (end > 0 && /\s/u.test(text.charAt(end - 1))) end--
  return end
}

// Use the compiler's lexical token boundaries. Scanning the raw text
// independently would mistake template and regular expression contents
// for comments.
/** @param {ts.SourceFile} source */
const commentInventory = source => {
  /** @type {Map<number, ts.CommentRange>} */
  const comments = new Map()
  /** @type {Map<number, Span>} */
  const attachments = new Map()
  /** @type {ts.Node[]} */
  const work = [source]
  while (work.length) {
    const node = work.pop()
    if (!node || ts.isJSDoc(node)) continue
    const member = approvable(node)
    if (member) {
      attachments.set(precedingEnd(source.text, node.getStart(source)),
        span(member))
    }
    collectComments(source.text, node, comments)
    for (const child of node.getChildren(source)) work.push(child)
  }
  return { comments, attachments }
}

/** @param {string} text @param {ts.Node} node
 * @param {Map<number, ts.CommentRange>} comments */
const collectComments = (text, node, comments) => {
  const ranges = [
    ...ts.getLeadingCommentRanges(text, node.pos) ?? [],
    ...ts.getTrailingCommentRanges(text, node.pos) ?? [],
    ...ts.getTrailingCommentRanges(text, node.end) ?? [],
  ]
  for (const range of ranges) {
    if (text.startsWith("/**", range.pos)) comments.set(range.end, range)
  }
}

/** @param {string} line */
const content = line => line.replace(/^[ \t]*\* /u, "")

/** @param {string} line */
const candidateLine = line =>
  /^@recursionBound(?:\s|$)/u.test(line.trimStart())

/** @param {string[]} lines @param {number} index */
const continuation = (lines, index) => {
  for (let next = index + 1; next < lines.length; next++) {
    const line = lines[next].replace(/^[ \t]*\* ?/u, "").trim()
    if (line.startsWith("@")) return false
    if (line.length) return true
  }
  return false
}

/** @param {string} text @param {ts.CommentRange} range */
const candidates = (text, range) => {
  const block = text.slice(range.pos + 3, range.end - 2)
  const lines = block.split(/\r\n|[\r\n\u2028\u2029]/u)
  /** @type {Candidate[]} */
  const result = []
  let offset = range.pos + 3
  for (const [index, line] of lines.entries()) {
    const value = content(line)
    if (candidateLine(value)) {
      const start = offset + line.indexOf("@recursionBound")
      result.push({ site: { start, end: offset + line.length },
        text: value, ownLine: index > 0 && index < lines.length - 1,
        continuation: continuation(lines, index) })
    }
    offset += line.length
    offset += text.startsWith("\r\n", offset) ? 2 : 1
  }
  return result
}

/** @param {Candidate} candidate @returns {Tag | undefined} */
const decodeTag = candidate => {
  const match = /^@recursionBound ([1-9][0-9]*) (.+)$/u.exec(candidate.text)
  if (!match || !candidate.ownLine || candidate.continuation) return
  const depth = Number(match[1])
  const reason = match[2]
  if (validDepth(depth) && validReason(reason)) {
    return { site: candidate.site, depth, reason }
  }
}

/** @param {Failure[]} failures @param {Span} site @param {string} category */
const fault = (failures, site, category) =>
  failures.push({ site, category, reason: category })

/** @param {Candidate[]} entries @param {Span | undefined} member
 * @param {Map<string, AttachedTag>} tags @param {Failure[]} failures */
const attach = (entries, member, tags, failures) => {
  for (const [index, entry] of entries.entries()) {
    if (!member) {
      fault(failures, entry.site, "misplaced-tag")
      continue
    }
    const identity = spanKey(member)
    const tag = decodeTag(entry)
    if (index > 0) fault(failures, entry.site, "duplicate-tag")
    else if (!tag) fault(failures, entry.site, "malformed-tag")
    tags.set(identity, { site: entry.site, tag: index === 0 ? tag : undefined })
  }
}

/** @param {ts.SourceFile} source */
export const readTags = source => {
  /** @type {Map<string, AttachedTag>} */
  const tags = new Map()
  /** @type {Failure[]} */
  const failures = []
  if (!source.text.includes("@recursionBound")) return { tags, failures }
  const { comments, attachments } = commentInventory(source)
  for (const [end, range] of comments) {
    attach(candidates(source.text, range), attachments.get(end), tags, failures)
  }
  return { tags, failures }
}
