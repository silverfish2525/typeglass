/** A vertex whose outgoing edges are its next array. */
export interface IndexNode {
  readonly next: readonly IndexNode[];
}

interface IntervalLabel {
  readonly minPost: Int32Array;
  readonly post: Int32Array;
}

interface ComponentData {
  readonly components: Int32Array;
  readonly offsets: Int32Array;
  readonly targets: Int32Array;
}

interface ComponentAssignment {
  readonly components: Int32Array;
  readonly count: number;
}

interface CloseResult {
  readonly stackSize: number;
  readonly componentCount: number;
}

interface GroupedVertices {
  readonly offsets: Int32Array;
  readonly vertices: Int32Array;
}

interface CondensedEdges {
  readonly offsets: Int32Array;
  readonly targets: Int32Array;
}

interface LabelData {
  readonly labels: readonly IntervalLabel[];
  readonly treePre: Int32Array;
  readonly treeEnd: Int32Array;
}

interface LabelResult {
  readonly label: IntervalLabel;
  readonly pre: Int32Array;
  readonly end: Int32Array;
}

const LABEL_COUNT = 3;
const RANDOM_MODULUS = 4_294_967_296;
const RANDOM_MULTIPLIER = 1_664_525;
const RANDOM_INCREMENT = 1_013_904_223;

const readInt = (data: Int32Array, index: number): number => data[index] ?? 0;

const readByte = (data: Uint8Array, index: number): number => data[index] ?? 0;

const readFloat = (data: Float64Array, index: number): number => data[index] ?? 0;

const requireId = (ids: ReadonlyMap<IndexNode, number>, node: IndexNode): number => {
  const id = ids.get(node);

  if (id === undefined) {
    throw new RangeError("Unknown index vertex");
  }

  return id;
};

const createRandom = (seed: number): (() => number) => {
  let state = seed % RANDOM_MODULUS;

  return () => {
    state = (state * RANDOM_MULTIPLIER + RANDOM_INCREMENT) % RANDOM_MODULUS;

    return state / RANDOM_MODULUS;
  };
};

const shuffle = (values: Int32Array, start: number, end: number, random: () => number): void => {
  for (let index = end - 1; index > start; index -= 1) {
    const swap = start + Math.floor(random() * (index - start + 1));
    const value = readInt(values, index);
    values[index] = readInt(values, swap);
    values[swap] = value;
  }
};

const closeComponent = (
  componentStack: Int32Array,
  components: Int32Array,
  onStack: Uint8Array,
  stackSize: number,
  vertex: number,
  componentCount: number
): CloseResult => {
  let size = stackSize;
  let member = -1;

  while (member !== vertex) {
    size -= 1;
    member = readInt(componentStack, size);
    onStack[member] = 0;
    components[member] = componentCount;
  }

  return { stackSize: size, componentCount: componentCount + 1 };
};

const propagateLow = (
  frameVertex: Int32Array,
  low: Int32Array,
  depth: number,
  vertexLow: number
): void => {
  if (depth > 0) {
    const parent = readInt(frameVertex, depth - 1);

    if (vertexLow < readInt(low, parent)) {
      low[parent] = vertexLow;
    }
  }
};

const assignComponents = (
  vertexCount: number,
  offsets: Int32Array,
  targets: Int32Array
): ComponentAssignment => {
  const index = new Int32Array(vertexCount).fill(-1);
  const low = new Int32Array(vertexCount);
  const onStack = new Uint8Array(vertexCount);
  const components = new Int32Array(vertexCount).fill(-1);
  const componentStack = new Int32Array(vertexCount);
  const frameVertex = new Int32Array(vertexCount);
  const frameEdge = new Int32Array(vertexCount);
  let discovery = 0;
  let componentCount = 0;
  let stackSize = 0;

  for (let root = 0; root < vertexCount; root += 1) {
    if (readInt(index, root) !== -1) {
      continue;
    }

    index[root] = discovery;
    low[root] = discovery;
    discovery += 1;
    componentStack[stackSize] = root;
    stackSize += 1;
    onStack[root] = 1;
    frameVertex[0] = root;
    frameEdge[0] = readInt(offsets, root);
    let depth = 1;

    while (depth > 0) {
      const frame = depth - 1;
      const vertex = readInt(frameVertex, frame);
      const edgePos = readInt(frameEdge, frame);
      const edgeEnd = readInt(offsets, vertex + 1);

      if (edgePos >= edgeEnd) {
        depth -= 1;
        const vertexLow = readInt(low, vertex);

        if (vertexLow === readInt(index, vertex)) {
          const { stackSize: nextStackSize, componentCount: nextComponentCount } = closeComponent(
            componentStack,
            components,
            onStack,
            stackSize,
            vertex,
            componentCount
          );

          stackSize = nextStackSize;
          componentCount = nextComponentCount;
        }

        propagateLow(frameVertex, low, depth, vertexLow);
        continue;
      }

      frameEdge[frame] = edgePos + 1;
      const target = readInt(targets, edgePos);
      const targetIndex = readInt(index, target);

      if (targetIndex === -1) {
        index[target] = discovery;
        low[target] = discovery;
        discovery += 1;
        componentStack[stackSize] = target;
        stackSize += 1;
        onStack[target] = 1;
        frameVertex[depth] = target;
        frameEdge[depth] = readInt(offsets, target);
        depth += 1;
      } else if (readByte(onStack, target) === 1 && targetIndex < readInt(low, vertex)) {
        low[vertex] = targetIndex;
      }
    }
  }

  return { components, count: componentCount };
};

const groupVertices = (
  vertexCount: number,
  componentCount: number,
  components: Int32Array
): GroupedVertices => {
  const offsets = new Int32Array(componentCount + 1);

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const component = readInt(components, vertex);
    offsets[component] = readInt(offsets, component) + 1;
  }

  let total = 0;

  for (let component = 0; component < componentCount; component += 1) {
    const count = readInt(offsets, component);
    offsets[component] = total;
    total += count;
  }

  offsets[componentCount] = total;
  const cursor = new Int32Array(offsets.subarray(0, componentCount));
  const vertices = new Int32Array(vertexCount);

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const component = readInt(components, vertex);
    const position = readInt(cursor, component);
    vertices[position] = vertex;
    cursor[component] = position + 1;
  }

  return { offsets, vertices };
};

const countCondensedEdges = (
  componentCount: number,
  offsets: Int32Array,
  targets: Int32Array,
  components: Int32Array,
  grouped: GroupedVertices
): Int32Array => {
  const degrees = new Int32Array(componentCount);
  const seen = new Int32Array(componentCount).fill(-1);

  for (let component = 0; component < componentCount; component += 1) {
    const vertexStart = readInt(grouped.offsets, component);
    const vertexEnd = readInt(grouped.offsets, component + 1);

    for (let position = vertexStart; position < vertexEnd; position += 1) {
      const vertex = readInt(grouped.vertices, position);
      const edgeStart = readInt(offsets, vertex);
      const edgeEnd = readInt(offsets, vertex + 1);

      for (let edge = edgeStart; edge < edgeEnd; edge += 1) {
        const target = readInt(targets, edge);
        const targetComponent = readInt(components, target);

        if (targetComponent === component || readInt(seen, targetComponent) === component) {
          continue;
        }

        seen[targetComponent] = component;
        degrees[component] = readInt(degrees, component) + 1;
      }
    }
  }

  return degrees;
};

const condenseEdges = (
  componentCount: number,
  offsets: Int32Array,
  targets: Int32Array,
  components: Int32Array,
  grouped: GroupedVertices
): CondensedEdges => {
  const degrees = countCondensedEdges(componentCount, offsets, targets, components, grouped);

  const condensedOffsets = new Int32Array(componentCount + 1);
  let total = 0;

  for (let component = 0; component < componentCount; component += 1) {
    condensedOffsets[component] = total;
    total += readInt(degrees, component);
  }

  condensedOffsets[componentCount] = total;
  const condensedTargets = new Int32Array(total);
  const cursor = new Int32Array(condensedOffsets.subarray(0, componentCount));
  const seen = new Int32Array(componentCount).fill(-1);

  for (let component = 0; component < componentCount; component += 1) {
    const vertexStart = readInt(grouped.offsets, component);
    const vertexEnd = readInt(grouped.offsets, component + 1);

    for (let position = vertexStart; position < vertexEnd; position += 1) {
      const vertex = readInt(grouped.vertices, position);
      const edgeStart = readInt(offsets, vertex);
      const edgeEnd = readInt(offsets, vertex + 1);

      for (let edge = edgeStart; edge < edgeEnd; edge += 1) {
        const target = readInt(targets, edge);
        const targetComponent = readInt(components, target);

        if (targetComponent === component || readInt(seen, targetComponent) === component) {
          continue;
        }

        seen[targetComponent] = component;
        const write = readInt(cursor, component);
        condensedTargets[write] = targetComponent;
        cursor[component] = write + 1;
      }
    }
  }

  return { offsets: condensedOffsets, targets: condensedTargets };
};

const buildComponentArrays = (
  vertexCount: number,
  offsets: Int32Array,
  targets: Int32Array
): ComponentData => {
  const assignment = assignComponents(vertexCount, offsets, targets);
  const grouped = groupVertices(vertexCount, assignment.count, assignment.components);

  const condensed = condenseEdges(
    assignment.count,
    offsets,
    targets,
    assignment.components,
    grouped
  );

  return {
    components: assignment.components,
    offsets: condensed.offsets,
    targets: condensed.targets,
  };
};

const buildLabel = (
  componentCount: number,
  offsets: Int32Array,
  targets: Int32Array,
  labelIndex: number,
  frameVertex: Int32Array,
  frameEdge: Int32Array
): LabelResult => {
  const random = createRandom(labelIndex * 2_654_435_761 + 17);
  const orderedTargets = new Int32Array(targets);

  for (let component = 0; component < componentCount; component += 1) {
    const start = readInt(offsets, component);
    const end = readInt(offsets, component + 1);

    if (end - start > 1) {
      shuffle(orderedTargets, start, end, random);
    }
  }

  const rootOffset = Math.floor(random() * componentCount);
  const post = new Int32Array(componentCount);
  const visited = new Uint8Array(componentCount);
  const pre = new Int32Array(componentCount);
  const end = new Int32Array(componentCount);
  let discovered = 0;
  let ordered = 0;

  for (let step = 0; step < componentCount; step += 1) {
    const root =
      labelIndex === 0 ? componentCount - 1 - step : (rootOffset + step) % componentCount;

    if (readByte(visited, root) !== 0) {
      continue;
    }

    visited[root] = 1;
    pre[root] = discovered;
    discovered += 1;
    frameVertex[0] = root;
    frameEdge[0] = readInt(offsets, root);
    let depth = 1;

    while (depth > 0) {
      const frame = depth - 1;
      const vertex = readInt(frameVertex, frame);
      const edgePos = readInt(frameEdge, frame);
      const edgeEnd = readInt(offsets, vertex + 1);

      if (edgePos >= edgeEnd) {
        post[vertex] = ordered;
        ordered += 1;
        end[vertex] = discovered - 1;
        depth -= 1;
        continue;
      }

      frameEdge[frame] = edgePos + 1;
      const target = readInt(orderedTargets, edgePos);

      if (readByte(visited, target) === 0) {
        visited[target] = 1;
        pre[target] = discovered;
        discovered += 1;
        frameVertex[depth] = target;
        frameEdge[depth] = readInt(offsets, target);
        depth += 1;
      }
    }
  }

  const minPost = new Int32Array(componentCount);

  for (let component = 0; component < componentCount; component += 1) {
    let minimum = readInt(post, component);
    const edgeStart = readInt(offsets, component);
    const edgeEnd = readInt(offsets, component + 1);

    for (let edge = edgeStart; edge < edgeEnd; edge += 1) {
      const candidate = readInt(minPost, readInt(targets, edge));

      if (candidate < minimum) {
        minimum = candidate;
      }
    }

    minPost[component] = minimum;
  }

  return { label: { minPost, post }, pre, end };
};

const buildLabels = (
  componentCount: number,
  offsets: Int32Array,
  targets: Int32Array
): LabelData => {
  const labels: IntervalLabel[] = [];
  let treePre: Int32Array = new Int32Array(componentCount);
  let treeEnd: Int32Array = new Int32Array(componentCount);
  const frameVertex = new Int32Array(componentCount);
  const frameEdge = new Int32Array(componentCount);

  for (let labelIndex = 0; labelIndex < LABEL_COUNT; labelIndex += 1) {
    const result = buildLabel(componentCount, offsets, targets, labelIndex, frameVertex, frameEdge);
    labels.push(result.label);

    if (labelIndex === 0) {
      treePre = result.pre;
      treeEnd = result.end;
    }
  }

  return { labels, treePre, treeEnd };
};

/**
 * Immutable reachability index over a condensed directed graph.
 *
 * Construction is iterative and takes O(V + E) time and space. Queries prune with interval labels
 * and then search the condensed graph with the same labels.
 */
export class ReachIndex {
  readonly #nodeComponents: ReadonlyMap<IndexNode, number>;
  readonly #offsets: Int32Array;
  readonly #targets: Int32Array;
  readonly #labels: readonly IntervalLabel[];
  readonly #treePre: Int32Array;
  readonly #treeEnd: Int32Array;
  readonly #marks: Float64Array;
  readonly #stack: Int32Array;
  #search = 0;

  /**
   * Build the index from the given vertices in O(V + E) time and space.
   *
   * The iterative strongly connected component pass numbers sinks first, condenses duplicate
   * edges into CSR arrays, and computes three seeded DFS interval labels.
   */
  constructor(nodes: readonly IndexNode[]) {
    const vertexCount = nodes.length;
    const ids = new Map<IndexNode, number>();

    for (const node of nodes) {
      ids.set(node, ids.size);
    }

    const offsets = new Int32Array(vertexCount + 1);
    const degrees = new Int32Array(vertexCount);
    let vertexIndex = 0;

    for (const node of nodes) {
      degrees[vertexIndex] = node.next.length;
      vertexIndex += 1;
    }

    let totalEdges = 0;

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      offsets[vertex] = totalEdges;
      totalEdges += readInt(degrees, vertex);
    }

    offsets[vertexCount] = totalEdges;
    const targets = new Int32Array(totalEdges);
    const cursor = new Int32Array(offsets.subarray(0, vertexCount));
    vertexIndex = 0;

    for (const node of nodes) {
      let position = readInt(cursor, vertexIndex);

      for (const target of node.next) {
        targets[position] = requireId(ids, target);
        position += 1;
      }

      cursor[vertexIndex] = position;
      vertexIndex += 1;
    }

    const condensed = buildComponentArrays(vertexCount, offsets, targets);
    const componentCount = condensed.offsets.length - 1;
    const labelData = buildLabels(componentCount, condensed.offsets, condensed.targets);
    vertexIndex = 0;

    for (const node of nodes) {
      ids.set(node, readInt(condensed.components, vertexIndex));
      vertexIndex += 1;
    }

    this.#nodeComponents = ids;
    this.#offsets = condensed.offsets;
    this.#targets = condensed.targets;
    this.#labels = labelData.labels;
    this.#treePre = labelData.treePre;
    this.#treeEnd = labelData.treeEnd;
    this.#marks = new Float64Array(componentCount);
    this.#stack = new Int32Array(componentCount);
  }

  /**
   * Test whether `to` is reachable from `from`.
   *
   * Same-component pairs are immediately true, reverse component order immediately rejects,
   * interval labels reject most unreachable pairs, a DFS tree interval proves some reachable
   * pairs, and an iterative pruned search in O(V + E) worst-case time answers the rest.
   */
  canReach(from: IndexNode, to: IndexNode): boolean {
    const fromComponent = this.#nodeComponents.get(from);
    const toComponent = this.#nodeComponents.get(to);

    if (fromComponent === undefined || toComponent === undefined) {
      return false;
    }

    if (fromComponent === toComponent) {
      return true;
    }

    if (toComponent > fromComponent) {
      return false;
    }

    if (!this.#passesLabels(fromComponent, toComponent)) {
      return false;
    }

    if (this.#isTreeDescendant(fromComponent, toComponent)) {
      return true;
    }

    return this.#searchGraph(fromComponent, toComponent);
  }

  #passesLabels(from: number, to: number): boolean {
    for (const label of this.#labels) {
      if (readInt(label.minPost, from) > readInt(label.minPost, to)) {
        return false;
      }

      if (readInt(label.post, to) > readInt(label.post, from)) {
        return false;
      }
    }

    return true;
  }

  #isTreeDescendant(from: number, to: number): boolean {
    return (
      readInt(this.#treePre, from) <= readInt(this.#treePre, to) &&
      readInt(this.#treeEnd, to) <= readInt(this.#treeEnd, from)
    );
  }

  #searchGraph(from: number, to: number): boolean {
    this.#search += 1;
    const search = this.#search;
    this.#marks[from] = search;
    this.#stack[0] = from;
    let size = 1;

    while (size > 0) {
      size -= 1;
      const current = readInt(this.#stack, size);
      const edgeStart = readInt(this.#offsets, current);
      const edgeEnd = readInt(this.#offsets, current + 1);

      for (let edge = edgeStart; edge < edgeEnd; edge += 1) {
        const next = readInt(this.#targets, edge);

        if (next === to) {
          return true;
        }

        if (readFloat(this.#marks, next) === search) {
          continue;
        }

        this.#marks[next] = search;

        if (next < to) {
          continue;
        }

        if (this.#isTreeDescendant(next, to)) {
          return true;
        }

        if (!this.#passesLabels(next, to)) {
          continue;
        }

        this.#stack[size] = next;
        size += 1;
      }
    }

    return false;
  }
}
