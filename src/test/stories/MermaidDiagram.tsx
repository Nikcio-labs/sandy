import { useId } from "react";

type Shape = "rect" | "round" | "diamond";

interface ParsedNode {
  id: string;
  label: string;
  shape: Shape;
}

interface ParsedEdge {
  from: string;
  to: string;
  label?: string;
}

interface ParsedGraph {
  direction: "LR" | "TD";
  title?: string;
  nodes: ParsedNode[];
  edges: ParsedEdge[];
}

interface LaidOutNode extends ParsedNode {
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  layer: number;
}

const NODE_TOKEN =
  /^([A-Za-z0-9_-]+)(?:\["([^"]+)"\]|\("([^"]+)"\)|\{"([^"]+)"\})?$/;

function parseNodeToken(raw: string): { node: ParsedNode; explicit: boolean } | null {
  const match = raw.trim().match(NODE_TOKEN);
  if (!match) return null;
  const [, id, rectLabel, roundLabel, diamondLabel] = match;
  if (rectLabel !== undefined) {
    return { node: { id, label: rectLabel, shape: "rect" }, explicit: true };
  }
  if (roundLabel !== undefined) {
    return { node: { id, label: roundLabel, shape: "round" }, explicit: true };
  }
  if (diamondLabel !== undefined) {
    return { node: { id, label: diamondLabel, shape: "diamond" }, explicit: true };
  }
  return { node: { id, label: id, shape: "rect" }, explicit: false };
}

function parseMermaid(code: string): ParsedGraph | null {
  const lines = code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return null;

  let direction: "LR" | "TD" = "LR";
  let title: string | undefined;
  const nodeMap = new Map<string, ParsedNode>();
  const edges: ParsedEdge[] = [];

  const upsert = (token: string): string | null => {
    const parsed = parseNodeToken(token);
    if (!parsed) return null;
    const existing = nodeMap.get(parsed.node.id);
    if (!existing) {
      nodeMap.set(parsed.node.id, parsed.node);
    } else if (parsed.explicit) {
      nodeMap.set(parsed.node.id, parsed.node);
    }
    return parsed.node.id;
  };

  for (const line of lines) {
    const titleMatch = line.match(/^%%\s*title:\s*(.+)$/i);
    if (titleMatch) {
      title = titleMatch[1].trim();
      continue;
    }
    if (line.startsWith("%%")) continue;
    const headerMatch = line.match(/^(?:flowchart|graph)\s+(LR|RL|TD|TB)$/i);
    if (headerMatch) {
      const dir = headerMatch[1].toUpperCase();
      direction = dir === "TD" || dir === "TB" ? "TD" : "LR";
      continue;
    }

    // Split chained edges like A["One"] -->|go| B["Two"] --> C["Three"].
    const segments: string[] = [];
    const edgeLabels: (string | undefined)[] = [];
    let cursor = 0;
    const arrowRe = /\s*(?:-->|---)\s*(?:\|([^|]+)\|\s*)?/g;
    let match: RegExpExecArray | null;
    while ((match = arrowRe.exec(line)) !== null) {
      segments.push(line.slice(cursor, match.index).trim());
      edgeLabels.push(match[1]?.trim());
      cursor = arrowRe.lastIndex;
    }
    if (edgeLabels.length > 0) {
      segments.push(line.slice(cursor).trim());
      for (let i = 0; i < edgeLabels.length; i += 1) {
        const from = upsert(segments[i]);
        const to = upsert(segments[i + 1]);
        if (from && to) edges.push({ from, to, label: edgeLabels[i] });
      }
      continue;
    }

    upsert(line);
  }

  const nodes = [...nodeMap.values()];
  if (!nodes.length) return null;
  return { direction, title, nodes, edges };
}

function wrapLabel(label: string, maxChars = 19): string[] {
  if (label.length <= maxChars) return [label];
  const words = label.split(/\s+/);
  const first: string[] = [];
  const second: string[] = [];
  for (const word of words) {
    const line = first.join(" ");
    if (!first.length || `${line} ${word}`.length <= maxChars) {
      first.push(word);
    } else {
      second.push(word);
    }
  }
  if (!second.length) return [first.join(" ")];
  const secondLine = second.join(" ");
  if (secondLine.length <= maxChars + 6) return [first.join(" "), secondLine];
  const mid = Math.ceil(second.length / 2);
  return [first.join(" "), second.slice(0, mid).join(" "), second.slice(mid).join(" ")];
}

function layoutGraph(graph: ParsedGraph): {
  nodes: LaidOutNode[];
  width: number;
  height: number;
  byId: Map<string, LaidOutNode>;
  edgeMetrics: { edge: ParsedEdge; d: string; labelX: number; labelY: number; pillW: number }[];
  topPad: number;
  bottomPad: number;
} {
  const { direction, nodes, edges } = graph;
  const ids = nodes.map((n) => n.id);
  const outgoing = new Map<string, string[]>(ids.map((id) => [id, []]));

  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    outgoing.get(edge.from)?.push(edge.to);
  }

  // Build an acyclic DFS spanning tree from the first node so cycles stay horizontal/progressive instead of collapsing to layer 0.
  const color = new Map<string, "visiting" | "done">();
  const backEdges = new Set<string>();
  const dagOutgoing = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));

  const dfs = (id: string) => {
    color.set(id, "visiting");
    for (const next of outgoing.get(id) ?? []) {
      const state = color.get(next);
      if (state === "visiting") {
        backEdges.add(`${id}->${next}`);
        continue;
      }
      dagOutgoing.get(id)?.push(next);
      indegree.set(next, (indegree.get(next) ?? 0) + 1);
      if (!state) dfs(next);
    }
    color.set(id, "done");
  };
  for (const id of ids) {
    if (!color.has(id)) dfs(id);
  }

  // Longest-path layering over the cycle-free edge set.
  const layerMap = new Map<string, number>(ids.map((id) => [id, 0]));
  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0);
  const remaining = new Map(indegree);
  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentLayer = layerMap.get(current) ?? 0;
    for (const next of dagOutgoing.get(current) ?? []) {
      layerMap.set(next, Math.max(layerMap.get(next) ?? 0, currentLayer + 1));
      const deg = (remaining.get(next) ?? 1) - 1;
      remaining.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  const layers = new Map<number, ParsedNode[]>();
  for (const node of nodes) {
    const layer = layerMap.get(node.id) ?? 0;
    const bucket = layers.get(layer) ?? [];
    bucket.push(node);
    layers.set(layer, bucket);
  }

  const sortedLayerKeys = [...layers.keys()].sort((a, b) => a - b);
  const charWidth = 7.1;
  const lineHeight = 17;
  const padX = 16;
  const padY = 10;
  const siblingGap = 34;
  const outerPad = 20;
  const labelWidth = (label?: string) => (label ? Math.max(44, Math.round(label.length * 6.5 + 16)) : 0);

  const sized = new Map<string, { lines: string[]; w: number; h: number }>();
  for (const node of nodes) {
    const lines = wrapLabel(node.label);
    const maxLen = Math.max(...lines.map((line) => line.length), 4);
    const extraW = node.shape === "diamond" ? 20 : node.shape === "round" ? 8 : 0;
    const w = Math.max(96, Math.round(maxLen * charWidth + padX * 2 + extraW));
    const h = Math.max(38, lines.length * lineHeight + padY * 2);
    sized.set(node.id, { lines, w, h });
  }

  const layerBreadth = sortedLayerKeys.map((key) => {
    const group = layers.get(key)!;
    const primary = group.reduce(
      (max, node) => Math.max(max, direction === "LR" ? sized.get(node.id)!.w : sized.get(node.id)!.h),
      0,
    );
    const cross =
      group.reduce(
        (sum, node) => sum + (direction === "LR" ? sized.get(node.id)!.h : sized.get(node.id)!.w),
        0,
      ) +
      Math.max(0, group.length - 1) * siblingGap;
    return { key, primary, cross };
  });

  // Expand each gap between adjacent layers so edge label pills sit cleanly between boxes without overlapping.
  const gaps = new Map<number, number>();
  for (const key of sortedLayerKeys) {
    let maxLabelW = 0;
    for (const edge of edges) {
      if (edge.from === edge.to || backEdges.has(`${edge.from}->${edge.to}`)) continue;
      const fromLayer = layerMap.get(edge.from) ?? 0;
      const toLayer = layerMap.get(edge.to) ?? 0;
      if (fromLayer === key && toLayer === key + 1) {
        maxLabelW = Math.max(maxLabelW, labelWidth(edge.label));
      }
    }
    const baseGap = direction === "LR" ? 58 : 48;
    gaps.set(key, Math.max(baseGap, maxLabelW + 24));
  }

  const maxCross = Math.max(...layerBreadth.map((entry) => entry.cross), 60);
  const laidOut: LaidOutNode[] = [];
  const byId = new Map<string, LaidOutNode>();
  let offset = outerPad;

  for (let i = 0; i < layerBreadth.length; i += 1) {
    const { key, primary, cross } = layerBreadth[i];
    const group = layers.get(key)!;
    let crossCursor = outerPad + (maxCross - cross) / 2;
    for (const node of group) {
      const { lines, w, h } = sized.get(node.id)!;
      const x = direction === "LR" ? offset + (primary - w) / 2 : crossCursor;
      const y = direction === "LR" ? crossCursor : offset + (primary - h) / 2;
      const placed: LaidOutNode = { ...node, lines, x, y, w, h, layer: key };
      laidOut.push(placed);
      byId.set(node.id, placed);
      crossCursor += (direction === "LR" ? h : w) + siblingGap;
    }
    if (i < layerBreadth.length - 1) offset += primary + (gaps.get(key) ?? 58);
    else offset += primary + outerPad;
  }

  let topPad = 0;
  let bottomPad = 0;
  const backIndexByPair = new Map<string, number>();
  let backCount = 0;
  let skipCount = 0;

  const edgeMetrics = edges
    .map((edge) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return null;
      const pillW = labelWidth(edge.label);

      if (from.id === to.id) {
        const cx = from.x + from.w / 2;
        const archY = from.y - 36;
        topPad = Math.max(topPad, 48);
        return {
          edge,
          d: `M ${cx - 18} ${from.y} C ${cx - 26} ${archY}, ${cx + 26} ${archY}, ${cx + 18} ${from.y}`,
          labelX: cx,
          labelY: archY + 6,
          pillW,
        };
      }

      const isBack = backEdges.has(`${from.id}->${to.id}`) || to.layer < from.layer;
      if (isBack) {
        const key = `${from.id}->${to.id}`;
        const slot = backIndexByPair.get(key) ?? backCount++;
        backIndexByPair.set(key, slot);
        const startX = from.x + from.w / 2;
        const startY = from.y;
        const endX = to.x + to.w / 2;
        const endY = to.y;
        const archY = Math.min(startY, endY) - 34 - slot * 28;
        topPad = Math.max(topPad, Math.max(0, 26 - archY));
        return {
          edge,
          d: `M ${startX} ${startY} C ${startX} ${archY}, ${endX} ${archY}, ${endX} ${endY}`,
          labelX: (startX + endX) / 2,
          labelY: Math.min(startY, endY) - 24 - slot * 28,
          pillW,
        };
      }

      const layerDiff = to.layer - from.layer;
      if (direction === "LR" && layerDiff > 1) {
        const slot = skipCount++;
        const startX = from.x + from.w / 2;
        const endX = to.x + to.w / 2;
        const middleNodes = laidOut.filter((n) => n.layer > from.layer && n.layer < to.layer);
        const minMidY = middleNodes.length ? Math.min(...middleNodes.map((n) => n.y)) : from.y;
        const maxMidBottom = middleNodes.length
          ? Math.max(...middleNodes.map((n) => n.y + n.h))
          : from.y + from.h;
        const routeAbove = slot % 2 === 0;
        if (routeAbove) {
          const archY = minMidY - 30 - Math.floor(slot / 2) * 26;
          topPad = Math.max(topPad, Math.max(0, 26 - archY));
          return {
            edge,
            d: `M ${startX} ${from.y} C ${startX} ${archY}, ${endX} ${archY}, ${endX} ${to.y}`,
            labelX: (startX + endX) / 2,
            labelY: archY + 8,
            pillW,
          };
        }
        const archY = maxMidBottom + 30 + Math.floor(slot / 2) * 26;
        bottomPad = Math.max(bottomPad, Math.max(0, archY - (maxCross + outerPad)));
        return {
          edge,
          d: `M ${startX} ${from.y + from.h} C ${startX} ${archY}, ${endX} ${archY}, ${endX} ${to.y + to.h}`,
          labelX: (startX + endX) / 2,
          labelY: archY - 8,
          pillW,
        };
      }

      const { d, labelX, labelY } = edgePath(from, to, direction);
      return { edge, d, labelX, labelY: edge.label ? labelY + 10 : labelY, pillW };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return {
    nodes: laidOut,
    width: Math.ceil(direction === "LR" ? offset : maxCross + outerPad * 2),
    height: Math.ceil(direction === "LR" ? maxCross + outerPad * 2 : offset),
    byId,
    edgeMetrics,
    topPad,
    bottomPad,
  };
}

function edgePath(
  from: LaidOutNode,
  to: LaidOutNode,
  direction: "LR" | "TD",
): { d: string; labelX: number; labelY: number } {
  if (direction === "LR") {
    const startX = from.x + from.w;
    const startY = from.y + from.h / 2;
    const endX = to.x;
    const endY = to.y + to.h / 2;
    const midX = (startX + endX) / 2;
    return {
      d: `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`,
      labelX: midX,
      labelY: (startY + endY) / 2 - 10,
    };
  }
  const startX = from.x + from.w / 2;
  const startY = from.y + from.h;
  const endX = to.x + to.w / 2;
  const endY = to.y;
  const midY = (startY + endY) / 2;
  return {
    d: `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`,
    labelX: (startX + endX) / 2,
    labelY: midY,
  };
}

/** Lightweight Sandy-themed SVG renderer for simple Mermaid flowcharts inside Storybook Docs. */
export function MermaidDiagram({ code }: { code: string }) {
  const markerId = `mermaid-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const graph = parseMermaid(code);
  if (!graph) {
    return (
      <pre className="my-4 overflow-x-auto rounded-card border border-line bg-surface-soft p-3 text-code text-ink">
        <code>{code}</code>
      </pre>
    );
  }
  const { nodes, width, height, edgeMetrics, topPad, bottomPad } = layoutGraph(graph);
  const label = graph.title ?? `Flow diagram: ${nodes.map((node) => node.label).join(" → ")}`;
  const totalHeight = height + topPad + bottomPad;

  return (
    <figure
      className="my-4 max-w-full overflow-x-auto rounded-lg border border-line bg-surface-soft p-3"
      style={{ marginLeft: 0, marginRight: 0 }}
    >
      <svg
        role="img"
        aria-label={label}
        width={width}
        height={totalHeight}
        viewBox={`0 ${-topPad} ${width} ${totalHeight}`}
        style={{ display: "block", maxWidth: "100%", height: "auto", fontFamily: "var(--body)" }}
      >
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--brand-dark)" />
          </marker>
        </defs>

        {edgeMetrics.map(({ edge, d }, index) => (
          <path
            key={`${edge.from}-${edge.to}-${index}`}
            d={d}
            fill="none"
            stroke="var(--brand-border)"
            strokeWidth="1.75"
            markerEnd={`url(#${markerId})`}
          />
        ))}

        {nodes.map((node, index) => {
          const isStart = index === 0;
          const fill =
            node.shape === "diamond"
              ? "var(--sand-soft)"
              : isStart
                ? "var(--brand-soft)"
                : "var(--surface)";
          const stroke =
            node.shape === "diamond"
              ? "var(--sand-border)"
              : isStart
                ? "var(--brand-border)"
                : "var(--line-strong)";
          const textColor =
            node.shape === "diamond"
              ? "var(--sand)"
              : isStart
                ? "var(--brand-dark)"
                : "var(--ink)";
          const radius = node.shape === "round" ? node.h / 2 : 8;
          const startY = node.y + node.h / 2 - ((node.lines.length - 1) * 16) / 2;
          return (
            <g key={node.id}>
              <rect
                x={node.x}
                y={node.y}
                width={node.w}
                height={node.h}
                rx={radius}
                ry={radius}
                fill={fill}
                stroke={stroke}
                strokeWidth="1.25"
              />
              {node.lines.map((line, lineIndex) => (
                <text
                  key={lineIndex}
                  x={node.x + node.w / 2}
                  y={startY + lineIndex * 16 + 4.5}
                  textAnchor="middle"
                  fill={textColor}
                  fontSize="12.5"
                  fontWeight={isStart ? "650" : "550"}
                >
                  {line}
                </text>
              ))}
            </g>
          );
        })}

        {edgeMetrics.map(({ edge, labelX, labelY, pillW }, index) =>
          edge.label ? (
            <g key={`label-${edge.from}-${edge.to}-${index}`}>
              <rect
                x={labelX - pillW / 2}
                y={labelY - 10}
                width={pillW}
                height={19}
                rx={9.5}
                fill="var(--surface)"
                stroke="var(--line)"
                strokeWidth="1"
              />
              <text
                x={labelX}
                y={labelY + 3.5}
                textAnchor="middle"
                fill="var(--muted)"
                fontSize="11"
                fontWeight="600"
              >
                {edge.label}
              </text>
            </g>
          ) : null,
        )}
      </svg>
    </figure>
  );
}
