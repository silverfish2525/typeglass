import stringWidth from "string-width";
import { describe, expect, it } from "vite-plus/test";

import { draw } from "../src/draw";
import type { GraphVertex, StructureModel } from "../src/draw";

interface RandomGraphCase {
  readonly drawing: string;
  readonly expectedEdges: readonly string[];
  readonly expectedVertices: readonly string[];
}

const parseDrawnEdges = (drawing: string): string[] => {
  const lines = drawing.split("\n");
  const edges: string[] = [];
  const middle = lines.find((line) => line.includes("│"));

  if (middle !== undefined) {
    const boxes = [...middle.matchAll(/│ (?<label>[^│]+) │/gu)].map((match) =>
      (match.groups?.["label"] ?? "").trim()
    );

    const connectors = [...middle.matchAll(/(?<connector>→|⇄)/gu)].map(
      (match) => match.groups?.["connector"] ?? ""
    );

    for (const [index, connector] of connectors.entries()) {
      const from = boxes[index];
      const to = boxes[index + 1];

      if (from !== undefined && to !== undefined) {
        edges.push(`${from}→${to}`);

        if (connector === "⇄") {
          edges.push(`${to}→${from}`);
        }
      }
    }
  }

  const alsoLine = lines.find((line) => line.startsWith("  also: "));

  if (alsoLine !== undefined) {
    const alsoText = alsoLine.slice("  also: ".length);

    for (const part of alsoText.split(", ")) {
      if (part.length > 0) {
        edges.push(part.replace(" → ", "→"));
      }
    }
  }

  for (const line of lines) {
    const match = /^ {2}(?<from>v\d+)(?: → (?<targets>.+))?$/u.exec(line);
    const targets = match?.groups?.["targets"];

    if (targets !== undefined) {
      const from = match?.groups?.["from"] ?? "";

      for (const target of targets.split(", ")) {
        edges.push(`${from}→${target}`);
      }
    }
  }

  return edges.toSorted();
};

const parseDrawnVertices = (drawing: string): string[] => {
  const lines = drawing.split("\n");
  const vertices = new Set<string>();
  const middle = lines.find((line) => line.includes("│"));

  if (middle !== undefined) {
    for (const match of middle.matchAll(/│ (?<label>[^│]+) │/gu)) {
      const label = (match.groups?.["label"] ?? "").trim();

      if (label.length > 0) {
        vertices.add(label);
      }
    }
  }

  const alsoLine = lines.find((line) => line.startsWith("  also: "));

  if (alsoLine !== undefined) {
    for (const part of alsoLine.slice("  also: ".length).split(", ")) {
      const [from, to] = part.split(" → ");

      if (from !== undefined) {
        vertices.add(from);
      }

      if (to !== undefined) {
        vertices.add(to);
      }
    }
  }

  const unconnectedLine = lines.find((line) => line.startsWith("  unconnected: "));

  if (unconnectedLine !== undefined) {
    for (const name of unconnectedLine.slice("  unconnected: ".length).split(", ")) {
      if (name.length > 0) {
        vertices.add(name);
      }
    }
  }

  for (const line of lines) {
    const match = /^ {2}(?<name>v\d+)(?: → .*)?$/u.exec(line);

    if (match !== null) {
      vertices.add(match.groups?.["name"] ?? "");
    }
  }

  vertices.delete("");

  return [...vertices].toSorted();
};

const createRandomGraph = (
  randomInt: (minimum: number, maximum: number) => number
): {
  readonly vertices: readonly GraphVertex[];
  readonly expectedEdges: readonly string[];
  readonly expectedVertices: readonly string[];
} => {
  const vertexCount = randomInt(2, 7);
  const names = Array.from({ length: vertexCount }, (_, index) => `v${index}`);
  const isolatedCount = Math.min(vertexCount - 1, randomInt(1, 2));
  const activeCount = vertexCount - isolatedCount;
  const edgeSet = new Set<string>();
  const edges: { from: string; to: string }[] = [];
  const edgeLimit = randomInt(0, 8);

  for (let index = 0; index < edgeLimit; index += 1) {
    const from = names[randomInt(0, activeCount - 1)] ?? "v0";
    const to = names[randomInt(0, activeCount - 1)] ?? "v0";
    const key = `${from}→${to}`;

    if (!edgeSet.has(key)) {
      edgeSet.add(key);
      edges.push({ from, to });
    }
  }

  const vertices = names.map((name) => ({
    name,
    targets: edges.flatMap((edge) => (edge.from === name ? [edge.to] : [])),
  }));

  return {
    vertices,
    expectedEdges: edges.map((edge) => `${edge.from}→${edge.to}`).toSorted(),
    expectedVertices: names.toSorted(),
  };
};

const createRandomGraphCases = (): RandomGraphCase[] => {
  let state = 987_654_321;

  const next = (): number => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;

    return state / 4_294_967_296;
  };

  const randomInt = (minimum: number, maximum: number): number =>
    minimum + Math.floor(next() * (maximum - minimum + 1));

  return Array.from({ length: 500 }, () => {
    const graph = createRandomGraph(randomInt);

    return {
      drawing: draw({ kind: "graph", vertices: graph.vertices, more: 0 }),
      expectedEdges: graph.expectedEdges,
      expectedVertices: graph.expectedVertices,
    };
  });
};

const createChainGraph = (
  count: number
): { readonly vertices: GraphVertex[]; readonly drawing: string } => {
  const vertices: GraphVertex[] = [];
  const lines = ["Graph:"];

  for (let index = 0; index < count; index += 1) {
    const targets = index < count - 1 ? [`v${index + 1}`] : [];
    const name = `v${index}`;

    vertices.push({ name, targets });
    lines.push(targets.length > 0 ? `  ${name} → ${targets.join(", ")}` : `  ${name}`);
  }

  return { vertices, drawing: lines.join("\n") };
};

const createDenseGraph = (): GraphVertex[] => {
  const vertices: { readonly name: string; readonly targets: string[] }[] = Array.from(
    { length: 6 },
    (_, index) => ({ name: `v${index}`, targets: [] })
  );

  for (let index = 0; index < 9; index += 1) {
    const vertex = vertices[index % 3];

    if (vertex !== undefined) {
      vertex.targets.push(`v${(index % 3) + 3}`);
    }
  }

  return vertices;
};

const drawWord = (word: string): string => draw({ kind: "trie", words: [word], more: 0 });

describe(draw, () => {
  it("draws the stack example", () => {
    const model: StructureModel = {
      kind: "stack",
      contents: {
        items: ["1", "2", '"three"'],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      [
        "Stack, last in is first out:",
        "   push ↓  ↑ pop",
        '     │ "three" │ ← top',
        "     │    2    │",
        "     │    1    │",
        "     └─────────┘",
      ].join("\n")
    );
  });

  it("draws an empty stack", () => {
    const model: StructureModel = { kind: "stack", contents: { items: [], more: 0 } };

    expect(draw(model)).toBe(
      [
        "Stack, last in is first out:",
        "   push ↓  ↑ pop",
        "     │         │",
        "     └─────────┘",
      ].join("\n")
    );
  });

  it("draws one stack item", () => {
    const model: StructureModel = { kind: "stack", contents: { items: ["1"], more: 0 } };

    expect(draw(model)).toBe(
      ["Stack, last in is first out:", "push ↓  ↑ pop", "     │ 1 │ ← top", "     └───┘"].join("\n")
    );
  });

  it("draws the queue example", () => {
    const model: StructureModel = {
      kind: "queue",
      contents: {
        items: ["1", "2", "3"],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      [
        "Queue:",
        "         ┌───────────────┐",
        "  out ←    1  │  2  │  3    ← in",
        "         └───────────────┘",
      ].join("\n")
    );
  });

  it("draws an empty queue", () => {
    const model: StructureModel = { kind: "queue", contents: { items: [], more: 0 } };

    expect(draw(model)).toBe(
      ["Queue:", "         ┌─────────┐", "  out ←               ← in", "         └─────────┘"].join(
        "\n"
      )
    );
  });

  it("draws one queue item", () => {
    const model: StructureModel = { kind: "queue", contents: { items: ["x"], more: 0 } };

    expect(draw(model)).toBe(
      ["Queue:", "         ┌───┐", "  out ←    x    ← in", "         └───┘"].join("\n")
    );
  });

  it("draws the heap example", () => {
    const model: StructureModel = {
      kind: "heap",
      order: "smallest",
      contents: {
        items: ["1", "3", "5"],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      ["Heap, smallest first:", "        1", "      ┌─┴─┐", "      3   5"].join("\n")
    );
  });

  it("draws the largest first heap", () => {
    const model: StructureModel = {
      kind: "heap",
      order: "largest",
      contents: {
        items: ["5", "3", "1"],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      ["Heap, largest first:", "        5", "      ┌─┴─┐", "      3   1"].join("\n")
    );
  });

  it("draws an empty heap", () => {
    const model: StructureModel = {
      kind: "heap",
      order: "smallest",
      contents: { items: [], more: 0 },
    };

    expect(draw(model)).toBe("Heap, smallest first:");
  });

  it("draws a graph in list form", () => {
    const model: StructureModel = {
      kind: "graph",
      vertices: [
        { name: "a", targets: ["b", "c"] },
        { name: "b", targets: [] },
        { name: "c", targets: [] },
      ],
      more: 0,
    };

    expect(draw(model)).toBe(["Graph:", "  a → b, c", "  b", "  c"].join("\n"));
  });

  it("draws a one-vertex graph as a list", () => {
    const model: StructureModel = {
      kind: "graph",
      vertices: [{ name: "pay", targets: [] }],
      more: 0,
    };

    expect(draw(model)).toBe(["Graph:", "  pay"].join("\n"));
  });

  it("shows unknown and cut-off graph targets in the list", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: null },
          { name: "b", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", "  a → ?", "  b"].join("\n"));
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["b", "c"], moreTargets: 1 },
          { name: "b", targets: [] },
          { name: "c", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", "  a → b, c, … 1 more", "  b", "  c"].join("\n"));
  });

  it("draws a vertex named with an ellipsis as a real vertex", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["…"] },
          { name: "…", targets: ["b"] },
          { name: "b", targets: [] },
        ],
        more: 0,
      })
    ).toBe(
      [
        "Graph:",
        "  ┌───┐   ┌───┐   ┌───┐",
        "  │ a │ → │ … │ → │ b │",
        "  └───┘   └───┘   └───┘",
      ].join("\n")
    );
  });

  it("uses a list before the picture limits of six vertices and eight edges", () => {
    const chain = createChainGraph(7);
    const edgeDrawing = draw({ kind: "graph", vertices: createDenseGraph(), more: 0 });

    expect(draw({ kind: "graph", vertices: chain.vertices, more: 0 })).toBe(chain.drawing);
    expect(edgeDrawing).toContain("Graph:");
    expect(edgeDrawing).not.toContain("┌");
  });

  it("draws a path graph with boxes and arrows", () => {
    const model: StructureModel = {
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay"] },
        { name: "pay", targets: [] },
      ],
      more: 0,
    };

    expect(draw(model)).toBe(
      [
        "Graph:",
        "  ┌──────┐   ┌──────┐   ┌─────┐",
        "  │ home │ → │ shop │ → │ pay │",
        "  └──────┘   └──────┘   └─────┘",
      ].join("\n")
    );
  });

  it("draws a cycle graph with an arrow back", () => {
    const model: StructureModel = {
      kind: "graph",
      vertices: [
        { name: "home", targets: ["shop"] },
        { name: "shop", targets: ["pay"] },
        { name: "pay", targets: ["home"] },
      ],
      more: 0,
    };

    expect(draw(model)).toBe(
      [
        "Graph:",
        "  ┌──────┐   ┌──────┐   ┌─────┐",
        "  │ home │ → │ shop │ → │ pay │",
        "  └──────┘   └──────┘   └─────┘",
        "  also: pay → home",
      ].join("\n")
    );
  });

  it("draws the matrix example", () => {
    const model: StructureModel = {
      kind: "matrix",
      rows: 2,
      cols: 2,
      cells: [
        ["4", "5"],
        ["10", "11"],
      ],
    };

    expect(draw(model)).toBe(
      ["Matrix 2 × 2:", "  ┌        ┐", "  │  4   5 │", "  │ 10  11 │", "  └        ┘"].join("\n")
    );
  });

  it("draws unknown matrix cells and a matrix with unknown size", () => {
    const model: StructureModel = {
      kind: "matrix",
      rows: 1,
      cols: 2,
      cells: [["1", "·"]],
    };

    expect(draw(model)).toBe(
      ["Matrix 1 × 2:", "  ┌      ┐", "  │ 1  · │", "  └      ┘"].join("\n")
    );
    expect(draw({ kind: "matrix", rows: 2, cols: null, itemType: "number" })).toBe(
      "Matrix 2 × ?, holds number:"
    );
    expect(draw({ kind: "matrix", rows: null, cols: 3, itemType: "number" })).toBe(
      "Matrix ? × 3, holds number:"
    );
  });

  it("draws sizes only when the multiplication limit is exceeded", () => {
    expect(draw({ kind: "matrix", rows: 200, cols: 200, cells: null })).toBe("Matrix 200 × 200");
  });

  it("draws limits with more items and more cells", () => {
    const stack: StructureModel = {
      kind: "stack",
      contents: {
        items: [1, 2, 3, 4, 5, 6, 7, 8].map(String),
        more: 40,
      },
    };

    expect(draw(stack)).toBe(
      [
        "Stack, last in is first out:",
        "push ↓  ↑ pop",
        "     │ 8 │ ← top",
        "     │ 7 │",
        "     │ 6 │",
        "     │ 5 │",
        "     │ 4 │",
        "     │ 3 │",
        "     │ 2 │",
        "     │ 1 │",
        "     └───┘",
        "     … 40 more",
      ].join("\n")
    );

    const matrix: StructureModel = {
      kind: "matrix",
      rows: 10,
      cols: 10,
      cells: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => "0")),
    };

    expect(draw(matrix)).toBe(
      [
        "Matrix 10 × 10:",
        "  ┌                        ┐",
        ...Array.from({ length: 8 }, () => "  │ 0  0  0  0  0  0  0  0 │"),
        "  └                        ┘",
        "  … 10 × 10 in total",
      ].join("\n")
    );

    const queue: StructureModel = {
      kind: "queue",
      contents: {
        items: ["a"],
        more: 40,
      },
    };

    expect(draw(queue)).toBe(
      [
        "Queue:",
        "         ┌───┐",
        "  out ←    a    ← in",
        "         └───┘",
        "         … 40 more",
      ].join("\n")
    );

    const graph: StructureModel = {
      kind: "graph",
      vertices: [{ name: "a", targets: [] }],
      more: 40,
    };

    expect(draw(graph)).toBe(["Graph:", "  a", "  … 40 more"].join("\n"));

    const heap: StructureModel = {
      kind: "heap",
      order: "smallest",
      contents: {
        items: ["1"],
        more: 40,
      },
    };

    expect(draw(heap)).toBe(["Heap, smallest first:", "      1", "      … 40 more"].join("\n"));
  });

  it("keeps a stack item that fits the drawing width", () => {
    const model: StructureModel = {
      kind: "stack",
      contents: {
        items: ["abcdefghijklmnopqrstuvwxyz"],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      [
        "Stack, last in is first out:",
        "             push ↓  ↑ pop",
        "     │ abcdefghijklmnopqrstuvwxyz │ ← top",
        "     └────────────────────────────┘",
      ].join("\n")
    );
  });

  it("shortens a stack item to the usable drawing width", () => {
    const model: StructureModel = {
      kind: "stack",
      contents: {
        items: ["abcdefghijklmnopqrstuvwxyz".repeat(4)],
        more: 0,
      },
    };

    const drawing = draw(model);

    expect(drawing).toBe(
      [
        "Stack, last in is first out:",
        "                            push ↓  ↑ pop",
        "     │ abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzab… │ ← top",
        "     └─────────────────────────────────────────────────────────┘",
      ].join("\n")
    );
    expect(Math.max(...drawing.split("\n").map((line) => stringWidth(line)))).toBe(70);
    expect(drawing).toContain("… │ ← top");
  });

  it("counts wide characters as two columns when shortening", () => {
    const model: StructureModel = {
      kind: "stack",
      contents: { items: ["界".repeat(40)], more: 0 },
    };

    const drawing = draw(model);

    expect(drawing).toBe(
      [
        "Stack, last in is first out:",
        "                            push ↓  ↑ pop",
        "     │ 界界界界界界界界界界界界界界界界界界界界界界界界界界界… │ ← top",
        "     └─────────────────────────────────────────────────────────┘",
      ].join("\n")
    );
    expect(Math.max(...drawing.split("\n").map((line) => stringWidth(line)))).toBe(70);
  });

  it("shows a nested collection value without cutting it at sixteen columns", () => {
    expect(draw({ kind: "stack", contents: { items: ["List(1, 2, 3)"], more: 0 } })).toBe(
      [
        "Stack, last in is first out:",
        "       push ↓  ↑ pop",
        "     │ List(1, 2, 3) │ ← top",
        "     └───────────────┘",
      ].join("\n")
    );
  });

  it("fits a queue of long labels into the drawing width", () => {
    const model: StructureModel = {
      kind: "queue",
      contents: {
        items: [
          "first long string value",
          "second even longer string value here",
          "third long string value",
        ],
        more: 0,
      },
    };

    const drawing = draw(model);

    expect(drawing).toBe(
      [
        "Queue:",
        "         ┌───────────────────────────────────────────────────┐",
        "  out ←    first long s…  │  second even …  │  third long s…    ← in",
        "         └───────────────────────────────────────────────────┘",
      ].join("\n")
    );
    expect(Math.max(...drawing.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(
      70
    );
  });

  it("keeps short labels and shortens only long ones side by side", () => {
    const drawing = draw({
      kind: "ordered-set",
      order: "smallest",
      contents: { items: ["1", "a very long ordered set label", "2"], more: 0 },
    });

    expect(drawing).toMatch(/│\s+1\s+│/u);
    expect(drawing).toMatch(/│\s+2\s+│/u);
    expect(drawing).toContain("…");
    expect(Math.max(...drawing.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(
      70
    );
  });

  it("fits a list of eight long items into the drawing width", () => {
    const model: StructureModel = {
      kind: "list",
      contents: {
        items: Array.from({ length: 8 }, (_, index) => `item-${index}-with-a-long-label`),
        more: 0,
      },
    };

    const drawing = draw(model);

    expect(drawing).toBe(
      [
        "List:",
        "  ┌───────┬───────┬───────┬───────┬───────┬───────┬───────┬───────┐",
        "  │ item… │ item… │ item… │ item… │ item… │ item… │ item… │ item… │",
        "  └───────┴───────┴───────┴───────┴───────┴───────┴───────┴───────┘",
        "      0       1       2       3       4       5       6       7",
      ].join("\n")
    );
    expect(Math.max(...drawing.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(
      70
    );
  });

  it("keeps borders straight for wide characters and emoji", () => {
    const model: StructureModel = {
      kind: "stack",
      contents: {
        items: ["界", "😀"],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      [
        "Stack, last in is first out:",
        "push ↓  ↑ pop",
        "     │ 😀 │ ← top",
        "     │ 界 │",
        "     └────┘",
      ].join("\n")
    );
    expect(stringWidth("界")).toBe(2);
    expect(stringWidth("😀")).toBe(2);
    expect(stringWidth("a")).toBe(1);
  });

  it("draws unknown content with the item type", () => {
    expect(draw({ kind: "stack", contents: { itemType: "number" } })).toBe(
      ["Stack, holds number:", "   push ↓  ↑ pop", "     │         │", "     └─────────┘"].join(
        "\n"
      )
    );
    expect(draw({ kind: "queue", contents: { itemType: "string" } })).toBe(
      [
        "Queue, holds string:",
        "         ┌─────────┐",
        "  out ←               ← in",
        "         └─────────┘",
      ].join("\n")
    );
    expect(draw({ kind: "graph", itemType: "string" })).toBe("Graph, holds string:");
  });

  it("draws a list with numbered slots", () => {
    const model: StructureModel = {
      kind: "list",
      contents: {
        items: ['"a"', '"b"', '"c"'],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      [
        "List:",
        "  ┌─────┬─────┬─────┐",
        '  │ "a" │ "b" │ "c" │',
        "  └─────┴─────┴─────┘",
        "     0     1     2",
      ].join("\n")
    );
  });

  it("draws an ordered set with its order", () => {
    const model: StructureModel = {
      kind: "ordered-set",
      order: "smallest",
      contents: {
        items: ["1", "2", "3"],
        more: 0,
      },
    };

    expect(draw(model)).toBe(
      ["OrderedSet, smallest first:", "  ┌───┬───┬───┐", "  │ 1 │ 2 │ 3 │", "  └───┴───┴───┘"].join(
        "\n"
      )
    );
    expect(
      draw({
        kind: "ordered-set",
        order: "largest",
        contents: {
          items: ["3", "2", "1"],
          more: 0,
        },
      })
    ).toBe(
      ["OrderedSet, largest first:", "  ┌───┬───┬───┐", "  │ 3 │ 2 │ 1 │", "  └───┴───┴───┘"].join(
        "\n"
      )
    );
  });

  it("draws bigint items with their kind's order", () => {
    expect(
      draw({
        kind: "stack",
        contents: {
          items: ["1n", "2n", "3n"],
          more: 0,
        },
      })
    ).toContain("│ 3n │ ← top");
    expect(
      draw({
        kind: "ordered-set",
        order: "smallest",
        contents: {
          items: ["1n", "2n", "3n"],
          more: 0,
        },
      })
    ).toBe(
      [
        "OrderedSet, smallest first:",
        "  ┌────┬────┬────┐",
        "  │ 1n │ 2n │ 3n │",
        "  └────┴────┴────┘",
      ].join("\n")
    );
    expect(
      draw({
        kind: "heap",
        order: "largest",
        contents: {
          items: ["3n", "2n", "1n"],
          more: 0,
        },
      })
    ).toBe(["Heap, largest first:", "       3n", "      ┌─┴──┐", "      2n  1n"].join("\n"));
  });

  it("draws a typed map with aligned columns", () => {
    const model: StructureModel = {
      kind: "typed-map",
      entries: [
        { name: "name", value: '"Ada"' },
        { name: "age", value: "36" },
      ],
      more: 0,
    };

    expect(draw(model)).toBe(["TypedMap:", '  name │ "Ada"', "  age  │ 36"].join("\n"));
    expect(draw({ kind: "typed-map", keyType: "string", itemType: "number" })).toBe(
      "TypedMap, holds number under string keys:"
    );
  });

  it("draws tries with shared prefixes and marks word ends", () => {
    expect(draw({ kind: "trie", words: ["car", "cart"], more: 0 })).toBe(
      ["Trie (· marks the end of a word):", "  car·", "  └─ t·"].join("\n")
    );
    expect(draw({ kind: "trie", words: ["car", "cart", "cat", "dog"], more: 0 })).toBe(
      [
        "Trie (· marks the end of a word):",
        "  ├─ ca",
        "  │  ├─ r·",
        "  │  │  └─ t·",
        "  │  └─ t·",
        "  └─ dog·",
      ].join("\n")
    );
    expect(draw({ kind: "trie", words: ["dog"], more: 0, mayAlsoHold: '"car", "cart"' })).toBe(
      ["Trie (· marks the end of a word):", '  may also hold "car", "cart"', "  dog·"].join("\n")
    );
    expect(
      draw({ kind: "trie", words: ["customer-000000001", "customer-000000002"], more: 0 })
    ).toBe(
      ["Trie (· marks the end of a word):", "  customer-00000000", "  ├─ 1·", "  └─ 2·"].join("\n")
    );
  });

  it("draws the empty word at the trie root", () => {
    const title = "Trie (· marks the end of a word):";

    expect(draw({ kind: "trie", words: [], more: 0 })).toBe(title);
    expect(draw({ kind: "trie", words: [""], more: 0 })).toBe([title, "  ·"].join("\n"));
    expect(draw({ kind: "trie", words: ["", "car"], more: 0 })).toBe(
      [title, "  ·", "  └─ car·"].join("\n")
    );
    expect(draw({ kind: "trie", words: [""], more: 0, mayAlsoHold: '"car"' })).toBe(
      [title, '  may also hold "car"', "  ·"].join("\n")
    );
    expect(draw({ kind: "trie", words: ["", "car"], more: 2, mayAlsoHold: '"dog"' })).toBe(
      [title, '  may also hold "dog"', "  ·", "  └─ car·", "  … 2 more"].join("\n")
    );
  });

  it("draws very long trie words without overflowing the stack", () => {
    const title = "Trie (· marks the end of a word):";
    const longWord = "x".repeat(20_000);
    const single = draw({ kind: "trie", words: [longWord], more: 0 });

    expect(single).toBe([title, `  ${"x".repeat(66)}…·`].join("\n"));
    expect(Math.max(...single.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(
      70
    );

    const shared = draw({
      kind: "trie",
      words: [`${longWord}1`, `${longWord}2`],
      more: 0,
    });

    expect(shared).toBe([title, `  ${"x".repeat(67)}…`, "  ├─ 1·", "  └─ 2·"].join("\n"));
    expect(Math.max(...shared.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(
      70
    );
  });

  it("never splits a surrogate pair in a trie common prefix", () => {
    expect(draw({ kind: "trie", words: ["\u{1F600}", "\u{1F601}"], more: 0 })).toBe(
      ["Trie (· marks the end of a word):", "  ├─ 😀·", "  └─ 😁·"].join("\n")
    );
  });

  it("shows empty, blank and control-character names in graphs and maps", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "", targets: ["x"] },
          { name: " ", targets: ["x"] },
          { name: "a\nb", targets: [] },
          { name: "x", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", '  "" → x', '  " " → x', String.raw`  a\nb`, "  x"].join("\n"));

    const map = draw({
      kind: "typed-map",
      entries: [
        { name: "", value: "1" },
        { name: " ", value: "2" },
        { name: "a\nb", value: "3" },
      ],
      more: 0,
    });

    expect(map.split("\n")).toHaveLength(4);
    expect(map).toContain('""');
    expect(map).toContain('" "');
    expect(map).toContain(String.raw`a\nb`);
    expect(draw({ kind: "trie", words: ["a\nb"], more: 0 })).toBe(
      ["Trie (· marks the end of a word):", String.raw`  a\nb·`].join("\n")
    );
  });

  it("keeps distinct graph edges when names contain NUL", () => {
    const drawing = draw({
      kind: "graph",
      vertices: [
        { name: "a", targets: ["b\u0000c"] },
        { name: "a\u0000b", targets: ["c"] },
        { name: "b\u0000c", targets: ["e"] },
        { name: "e", targets: ["c"] },
        { name: "c", targets: [] },
      ],
      more: 0,
    });

    expect(drawing).toContain(String.raw`b\u0000c`);
    expect(drawing).toContain(String.raw`also: a\u0000b → c`);
  });

  it("keeps every drawing within 70 columns for long and escaped text", () => {
    const long = "abc```界😀".repeat(30);

    const models: readonly StructureModel[] = [
      { kind: "stack", contents: { itemType: long } },
      { kind: "queue", contents: { itemType: long } },
      { kind: "list", contents: { itemType: long } },
      { kind: "ordered-set", order: "smallest", contents: { itemType: long } },
      { kind: "typed-map", keyType: "string", itemType: long },
      { kind: "graph", itemType: long },
      { kind: "matrix", rows: null, cols: null, itemType: long },
      {
        kind: "matrix",
        rows: 2,
        cols: 2,
        cells: [
          [long, long],
          [long, long],
        ],
      },
      { kind: "trie", words: ["```".repeat(100)], more: 0 },
      {
        kind: "trie",
        words: ["ok"],
        more: 0,
        mayAlsoHold: JSON.stringify("```".repeat(100)),
      },
    ];

    for (const model of models) {
      const drawing = draw(model);
      const width = Math.max(...drawing.split("\n").map((line) => stringWidth(line)));

      expect(width).toBeLessThanOrEqual(70);
    }
  });

  it("shows the number of cut-off graph targets and empty shown collections", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["b", "c"], moreTargets: 2 },
          { name: "b", targets: [] },
          { name: "c", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", "  a → b, c, … 2 more", "  b", "  c"].join("\n"));
    expect(draw({ kind: "list", contents: { items: [], more: 3 } })).toBe(
      ["List:", "  … 3 more"].join("\n")
    );
    expect(
      draw({
        kind: "ordered-set",
        order: "smallest",
        contents: { items: [], more: 2 },
      })
    ).toBe(["OrderedSet, smallest first:", "  … 2 more"].join("\n"));
    expect(draw({ kind: "typed-map", entries: [], more: 2 })).toBe(
      ["TypedMap:", "  … 2 more"].join("\n")
    );
    expect(draw({ kind: "trie", words: [], more: 2 })).toBe(
      ["Trie (· marks the end of a word):", "  … 2 more"].join("\n")
    );
  });

  it("shows a single hidden item", () => {
    expect(draw({ kind: "stack", contents: { items: ["1"], more: 1 } })).toBe(
      [
        "Stack, last in is first out:",
        "push ↓  ↑ pop",
        "     │ 1 │ ← top",
        "     └───┘",
        "     … 1 more",
      ].join("\n")
    );
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "home", targets: ["shop"] },
          { name: "shop", targets: ["pay"] },
          { name: "pay", targets: [] },
        ],
        more: 1,
      })
    ).toBe(["Graph:", "  home → shop", "  shop → pay", "  pay", "  … 1 more"].join("\n"));
  });

  it("draws bit flags and skips empty lines", () => {
    expect(draw({ kind: "bits", on: [0, 3, 31], offCount: 29, unknown: [] })).toBe(
      ["Bits:", "  on: 0, 3, 31", "  off: the other 29"].join("\n")
    );
    expect(draw({ kind: "bits", on: [], offCount: 0, unknown: [5] })).toBe(
      ["Bits:", "  unknown: 5"].join("\n")
    );
    expect(
      draw({
        kind: "bits",
        on: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        offCount: 0,
        unknown: [],
      })
    ).toBe(["Bits:", "  on: 0, 1, 2, 3, 4, 5, 6, 7, … 2 more"].join("\n"));
  });

  it("draws empty shapes for mutable structures", () => {
    expect(draw({ kind: "stack", label: "MutableStack", contents: { itemType: "number" } })).toBe(
      [
        "MutableStack, holds number:",
        "   push ↓  ↑ pop",
        "     │         │",
        "     └─────────┘",
      ].join("\n")
    );
    expect(draw({ kind: "queue", label: "MutableQueue", contents: { itemType: "number" } })).toBe(
      [
        "MutableQueue, holds number:",
        "         ┌─────────┐",
        "  out ←               ← in",
        "         └─────────┘",
      ].join("\n")
    );
  });

  it("draws small graphs with branches, loops and bidirectional edges", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "home", targets: ["shop"] },
          { name: "shop", targets: ["pay", "home"] },
          { name: "pay", targets: [] },
        ],
        more: 0,
      })
    ).toBe(
      [
        "Graph:",
        "  ┌──────┐   ┌──────┐   ┌─────┐",
        "  │ home │ ⇄ │ shop │ → │ pay │",
        "  └──────┘   └──────┘   └─────┘",
      ].join("\n")
    );
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["b", "d"] },
          { name: "b", targets: ["c"] },
          { name: "c", targets: ["c"] },
          { name: "d", targets: [] },
        ],
        more: 0,
      })
    ).toBe(
      [
        "Graph:",
        "  ┌───┐   ┌───┐   ┌───┐",
        "  │ a │ → │ b │ → │ c │",
        "  └───┘   └───┘   └───┘",
        "  also: a → d, c → c",
      ].join("\n")
    );
  });

  it("keeps the list form for short paths and fits a wide graph picture", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["b"] },
          { name: "b", targets: ["a"] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", "  a → b", "  b → a"].join("\n"));

    const wide = draw({
      kind: "graph",
      vertices: [
        { name: "vertexOneLongName", targets: ["vertexTwoLongName"] },
        { name: "vertexTwoLongName", targets: ["vertexThreeLongName"] },
        { name: "vertexThreeLongName", targets: ["vertexFourLongName"] },
        { name: "vertexFourLongName", targets: [] },
      ],
      more: 0,
    });

    expect(wide).toBe(
      [
        "Graph:",
        "  ┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐",
        "  │ vertexOne… │ → │ vertexTwo… │ → │ vertexThr… │ → │ vertexFou… │",
        "  └────────────┘   └────────────┘   └────────────┘   └────────────┘",
      ].join("\n")
    );
    expect(Math.max(...wide.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(70);
  });

  it("keeps backticks as they are", () => {
    expect(draw({ kind: "trie", words: ["a`b", "```"], more: 0 })).toBe(
      ["Trie (· marks the end of a word):", "  ├─ a`b·", "  └─ ```·"].join("\n")
    );
  });

  it("escapes control characters and shortens quoted blank names", () => {
    expect(draw({ kind: "trie", words: ["\b\f\n\r\t\u0000\u007F\u2028"], more: 0 })).toBe(
      ["Trie (· marks the end of a word):", String.raw`  "\b\f\n\r\t\u0000\u007f\u2028"·`].join(
        "\n"
      )
    );

    const drawing = draw({ kind: "trie", words: [" ".repeat(100)], more: 0 });

    expect(drawing).toBe(
      ["Trie (· marks the end of a word):", `  "${" ".repeat(65)}…·`].join("\n")
    );
    expect(Math.max(...drawing.split("\n").map((line) => stringWidth(line)))).toBeLessThanOrEqual(
      70
    );
  });

  it("draws __proto__ names and undefined values as content", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "__proto__", targets: ["constructor"] },
          { name: "constructor", targets: [] },
        ],
        more: 0,
      })
    ).toContain("__proto__ → constructor");
    expect(
      draw({
        kind: "typed-map",
        entries: [{ name: "__proto__", value: "undefined" }],
        more: 0,
      })
    ).toContain("__proto__ │ undefined");
    expect(draw({ kind: "stack", contents: { items: ["undefined"], more: 0 } })).toContain(
      "undefined"
    );
  });

  it("shows unconnected vertices under drawn graphs", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["b"] },
          { name: "b", targets: ["c"] },
          { name: "c", targets: [] },
          { name: "alone", targets: [] },
        ],
        more: 0,
      })
    ).toBe(
      [
        "Graph:",
        "  ┌───┐   ┌───┐   ┌───┐",
        "  │ a │ → │ b │ → │ c │",
        "  └───┘   └───┘   └───┘",
        "  unconnected: alone",
      ].join("\n")
    );
  });

  it("quotes names with edge whitespace or surrounding quotes in maps", () => {
    const plain = draw({
      kind: "typed-map",
      entries: [
        { name: "a", value: "1" },
        { name: "a ", value: "2" },
        { name: '"a"', value: "3" },
      ],
      more: 0,
    });

    expect(plain.split("\n")).toStrictEqual([
      "TypedMap:",
      "  a       │ 1",
      '  "a "    │ 2',
      String.raw`  "\"a\"" │ 3`,
    ]);
    expect(draw({ kind: "typed-map", entries: [{ name: "a", value: "1" }], more: 0 })).toBe(
      ["TypedMap:", "  a │ 1"].join("\n")
    );
  });

  it("quotes names with edge whitespace or surrounding quotes in graphs", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: [] },
          { name: "a ", targets: [] },
          { name: '"a"', targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", "  a", '  "a "', String.raw`  "\"a\""`].join("\n"));
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a ", targets: ["b ", "b"] },
          { name: "b", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", '  "a " → "b ", b', "  b"].join("\n"));

    const picture = draw({
      kind: "graph",
      vertices: [
        { name: " a", targets: ["b ", '"c"', "d "] },
        { name: "b ", targets: ['"c"'] },
        { name: '"c"', targets: [] },
        { name: "d ", targets: [] },
      ],
      more: 0,
    });

    expect(picture).toContain('│ " a" │');
    expect(picture).toContain('" a" → "d "');

    const unconnected = draw({
      kind: "graph",
      vertices: [
        { name: "a", targets: ["b"] },
        { name: "b", targets: ["c"] },
        { name: "c", targets: [] },
        { name: " e", targets: [] },
      ],
      more: 0,
    });

    expect(unconnected).toContain('unconnected: " e"');
  });

  it("quotes names with edge whitespace or surrounding quotes in tries", () => {
    expect(drawWord("a")).toBe(["Trie (· marks the end of a word):", "  a·"].join("\n"));
    expect(drawWord("a ")).toBe(["Trie (· marks the end of a word):", '  "a "·'].join("\n"));
    expect(drawWord(" a")).toBe(["Trie (· marks the end of a word):", '  " a"·'].join("\n"));
    expect(drawWord('"a"')).toBe(
      ["Trie (· marks the end of a word):", String.raw`  "\"a\""·`].join("\n")
    );
  });

  it("quotes names that could merge with map syntax", () => {
    const map = draw({
      kind: "typed-map",
      entries: [
        { name: "a, b", value: "1" },
        { name: "a → b", value: "2" },
        { name: String.raw`a\nb`, value: "3" },
        { name: "a\nb", value: "4" },
        { name: '"a', value: "5" },
        { name: "'a'", value: "6" },
        { name: "", value: "7" },
      ],
      more: 0,
    });

    for (const name of ["a, b", "a → b", String.raw`a\nb`, '"a', ""]) {
      expect(map).toContain(JSON.stringify(name));
    }

    expect(map).toContain("\n  a\\nb");
    expect(map).toContain("  'a' ");
  });

  it("quotes names that could merge with graph list syntax", () => {
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["a, b"] },
          { name: "a, b", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", '  a → "a, b"', '  "a, b"'].join("\n"));

    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "a", targets: ["a", "b"] },
          { name: "a", targets: [] },
          { name: "b", targets: [] },
        ],
        more: 0,
      })
    ).toBe(["Graph:", "  a → a, b", "  a", "  b"].join("\n"));

    expect(draw({ kind: "graph", vertices: [{ name: "a → b", targets: [] }], more: 0 })).toBe(
      ["Graph:", '  "a → b"'].join("\n")
    );

    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: String.raw`a\nb`, targets: ["a\nb"] },
          { name: "a\nb", targets: [] },
        ],
        more: 0,
      })
    ).toBe(
      ["Graph:", `  ${JSON.stringify(String.raw`a\nb`)} → a\\nb`, String.raw`  a\nb`].join("\n")
    );
  });

  it("quotes names that could merge with graph picture syntax", () => {
    const picture = draw({
      kind: "graph",
      vertices: [
        { name: "a, b", targets: ["c → d"] },
        { name: "c → d", targets: [String.raw`e\nf`] },
        { name: String.raw`e\nf`, targets: [] },
      ],
      more: 0,
    });

    expect(picture).toContain(`│ ${JSON.stringify("a, b")} │`);
    expect(picture).toContain(JSON.stringify("c → d"));
    expect(picture).toContain(JSON.stringify(String.raw`e\nf`));
  });

  it("quotes names that could merge with also edges", () => {
    const also = draw({
      kind: "graph",
      vertices: [
        { name: "a", targets: ["b", "d, e", String.raw`f\ng`, "h → i"] },
        { name: "b", targets: ["c"] },
        { name: "c", targets: [] },
        { name: "d, e", targets: [] },
        { name: String.raw`f\ng`, targets: [] },
        { name: "h → i", targets: [] },
      ],
      more: 0,
    });

    expect(also).toContain(`a → ${JSON.stringify("d, e")}`);
    expect(also).toContain(`a → ${JSON.stringify(String.raw`f\ng`)}`);
    expect(also).toContain(`a → ${JSON.stringify("h → i")}`);
  });

  it("quotes names that could merge with unconnected vertices", () => {
    const unconnected = draw({
      kind: "graph",
      vertices: [
        { name: "x", targets: ["y"] },
        { name: "y", targets: ["z"] },
        { name: "z", targets: [] },
        { name: "a, b", targets: [] },
        { name: "c → d", targets: [] },
        { name: String.raw`e\nf`, targets: [] },
      ],
      more: 0,
    });

    expect(unconnected).toContain(
      `unconnected: ${JSON.stringify("a, b")}, ${JSON.stringify("c → d")}, ${JSON.stringify(String.raw`e\nf`)}`
    );
  });

  it("quotes names that could merge with trie syntax", () => {
    for (const name of ["a, b", "a → b", String.raw`a\nb`, '"a']) {
      expect(drawWord(name)).toBe(
        ["Trie (· marks the end of a word):", `  ${JSON.stringify(name)}·`].join("\n")
      );
    }

    expect(drawWord("a\nb")).toBe(
      ["Trie (· marks the end of a word):", String.raw`  a\nb·`].join("\n")
    );
    expect(drawWord("'a'")).toBe(["Trie (· marks the end of a word):", "  'a'·"].join("\n"));
  });

  it("shows unknown content and open maps and graphs", () => {
    expect(draw({ kind: "typed-map", keyType: "unknown", itemType: "unknown" })).toBe(
      "TypedMap, holds unknown under unknown keys:"
    );
    expect(
      draw({
        kind: "typed-map",
        entries: [{ name: "name", value: "string" }],
        more: 0,
        maybeMore: true,
      })
    ).toBe(["TypedMap:", "  name │ string", "  … maybe more"].join("\n"));
    expect(draw({ kind: "typed-map", entries: [], more: 0 })).toBe("TypedMap, empty:");
    expect(draw({ kind: "graph", itemType: "unknown" })).toBe("Graph, holds unknown:");
    expect(
      draw({
        kind: "graph",
        vertices: [
          { name: "home", targets: null },
          { name: "shop", targets: null },
        ],
        more: 0,
        maybeMore: true,
      })
    ).toBe(["Graph:", "  home → ?", "  shop → ?", "  … maybe more"].join("\n"));
  });

  it("uses the list form for repeated edges and loops", () => {
    const repeated = draw({
      kind: "graph",
      vertices: [
        { name: "a", targets: ["b", "b"] },
        { name: "b", targets: ["a", "a", "c"] },
        { name: "c", targets: ["c", "c"] },
      ],
      more: 0,
    });

    expect(repeated).toBe(["Graph:", "  a → b, b", "  b → a, a, c", "  c → c, c"].join("\n"));
    expect(repeated).not.toContain("┌");
  });

  it("renders every vertex and edge exactly once in 500 random graphs", () => {
    const cases = createRandomGraphCases();

    expect(cases.map((item) => parseDrawnEdges(item.drawing))).toStrictEqual(
      cases.map((item) => item.expectedEdges)
    );
    expect(cases.map((item) => parseDrawnVertices(item.drawing))).toStrictEqual(
      cases.map((item) => item.expectedVertices)
    );
  });
});
