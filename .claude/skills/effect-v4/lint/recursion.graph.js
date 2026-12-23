/** @typedef {{start: number, end: number}} Span */
/** @typedef {Span | "module"} Context */
/** @typedef {"call" | "construct" | "callback"} Kind */
/** @typedef {{from: Context, to: Span, site: Span, origin: Span,
 * kind: Kind}} Edge */
/** @typedef {{members: Span[], edges: Edge[], entries: Edge[],
 * witness: Edge[]}} Component */

/** @param {Span} left @param {Span} right */
export const compareSpan = (left, right) =>
  left.start - right.start || left.end - right.end

/** @param {Context} span */
const key = span => span === "module" ? span : span.start + ":" + span.end

/** @param {Context} left @param {Context} right */
const compareContext = (left, right) => {
  if (left === right) return 0
  if (left === "module") return -1
  if (right === "module") return 1
  return compareSpan(left, right)
}

/** @param {Edge} left @param {Edge} right */
export const compareEdge = (left, right) =>
  compareSpan(left.site, right.site) ||
  compareSpan(left.origin, right.origin) ||
  (left.kind < right.kind ? -1 : Number(left.kind > right.kind)) ||
  compareSpan(left.to, right.to) || compareContext(left.from, right.from)

/** @param {Map<string, Edge[]>} index @param {string} identity
 * @param {Edge} edge */
const append = (index, identity, edge) => {
  const existing = index.get(identity)
  if (existing) existing.push(edge)
  else index.set(identity, [edge])
}

/** @param {Edge[]} edges */
const indexes = edges => {
  /** @type {Map<string, Edge[]>} */
  const outbound = new Map()
  /** @type {Map<string, Edge[]>} */
  const inbound = new Map()
  for (const edge of edges) {
    append(outbound, key(edge.from), edge)
    append(inbound, key(edge.to), edge)
  }
  return { outbound, inbound }
}

// Kosaraju-Sharir: DFS finishing order followed by DFS on the transpose.
// Sharir, "A strong-connectivity algorithm and its applications in data
// flow analysis", Computers & Mathematics with Applications 7 (1981).
/** @param {Span[]} nodes @param {Map<string, Edge[]>} outbound */
const finishingOrder = (nodes, outbound) => {
  /** @type {string[]} */
  const order = []
  /** @type {Set<string>} */
  const visited = new Set()
  for (const node of nodes) finish(key(node), outbound, visited, order)
  return order
}

/** @param {string} root @param {Map<string, Edge[]>} outbound
 * @param {Set<string>} visited @param {string[]} order */
const finish = (root, outbound, visited, order) => {
  /** @type {{identity: string, exit: boolean}[]} */
  const work = [{ identity: root, exit: false }]
  while (work.length) {
    const frame = work.pop()
    if (!frame) throw new Error("missing DFS frame")
    if (frame.exit) {
      order.push(frame.identity)
      continue
    }
    if (visited.has(frame.identity)) continue
    visited.add(frame.identity)
    work.push({ identity: frame.identity, exit: true })
    for (const edge of outbound.get(frame.identity) ?? []) {
      work.push({ identity: key(edge.to), exit: false })
    }
  }
}

/** @param {string} root @param {Map<string, Edge[]>} inbound
 * @param {Set<string>} visited */
const collect = (root, inbound, visited) => {
  const members = []
  const work = [root]
  while (work.length) {
    const identity = work.pop()
    if (!identity) throw new Error("missing transpose frame")
    if (visited.has(identity)) continue
    visited.add(identity)
    members.push(identity)
    for (const edge of inbound.get(identity) ?? []) {
      if (edge.from !== "module") work.push(key(edge.from))
    }
  }
  return members
}

/** @param {string} origin @param {Edge} closing
 * @param {Map<string, Edge>} parents */
const reconstruct = (origin, closing, parents) => {
  const path = [closing]
  let current = key(closing.from)
  while (current !== origin) {
    const previous = parents.get(current)
    if (!previous) throw new Error("missing witness predecessor")
    path.push(previous)
    current = key(previous.from)
  }
  return path.reverse()
}

/** @param {Span} first @param {Edge[]} edges */
const shortestCycle = (first, edges) => {
  const origin = key(first)
  const { outbound } = indexes(edges)
  const queue = [origin]
  /** @type {Map<string, Edge>} */
  const parents = new Map()
  for (const identity of queue) {
    for (const edge of outbound.get(identity) ?? []) {
      const target = key(edge.to)
      if (target === origin) return reconstruct(origin, edge, parents)
      if (parents.has(target)) continue
      parents.set(target, edge)
      queue.push(target)
    }
  }
  throw new Error("cyclic component has no witness")
}

/** @param {Span[]} members @param {Map<string, Edge[]>} inbound
 * @returns {Component | undefined} */
const component = (members, inbound) => {
  const first = members[0]
  if (!first) return undefined
  const identities = new Set(members.map(key))
  /** @type {Edge[]} */
  const edges = []
  /** @type {Edge[]} */
  const entries = []
  for (const identity of identities) {
    for (const edge of inbound.get(identity) ?? []) {
      const destination = identities.has(key(edge.from)) ? edges : entries
      destination.push(edge)
    }
  }
  if (members.length === 1 && edges.length === 0) return undefined
  edges.sort(compareEdge)
  entries.sort(compareEdge)
  return { members, edges, entries, witness: shortestCycle(first, edges) }
}

/** @param {Span[]} nodes @param {Edge[]} edges @returns {Component[]} */
export const cyclicComponents = (nodes, edges) => {
  const { outbound, inbound } = indexes(edges)
  const byKey = new Map(nodes.map(node => [key(node), node]))
  const order = finishingOrder(nodes, outbound)
  /** @type {Set<string>} */
  const visited = new Set()
  /** @type {Component[]} */
  const components = []
  for (const identity of order.reverse()) {
    const members = collect(identity, inbound, visited).map(member => {
      const node = byKey.get(member)
      if (!node) throw new Error("edge refers to unknown callable")
      return node
    }).sort(compareSpan)
    const result = component(members, inbound)
    if (result) components.push(result)
  }
  return components.sort((left, right) =>
    compareContext(left.members[0] ?? "module", right.members[0] ?? "module"))
}
