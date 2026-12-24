/**
 * The flow diagram: a Sankey diagram of a town's money per resident, from where it comes from (left),
 * through the bodies that spend it (middle), to what they spend it on (right). Each band is as thick
 * as the money it carries.
 *
 * ## Design
 *
 * Color shows which body the money belongs to, in the same order as the property tax chart: schools,
 * town, county, library. Sources are gray, as they can feed several bodies. Bands are a light
 * wash of their body's color; pointing at a node or band darkens the bands it touches and fades the
 * rest. With `shouldHighlightResidential`, the bands of property tax on homes and apartments are lit
 * while nothing is pointed at, and the rest muted, so the reader sees what residents pay through
 * property tax. Every node has a label with its amount per resident, and a tooltip on hover and keyboard focus
 * with its description. A table view below lists every flow.
 *
 * The diagram needs about 760 pixels of width for its labels. On a narrower screen it scrolls sideways
 * rather than squeezing the labels together.
 */

import { sankey, sankeyLinkHorizontal, type SankeyLink, type SankeyNode } from 'd3-sankey';
import { useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import {
  isResidentialLink,
  isResidentialSource,
  residentialShareOf,
  type FlowGraph,
  type FlowLink,
  type FlowNode,
} from '../budget/flows.ts';
import { formatMoney, formatPercent, LEVY_BODY_ORDER, type LevyBody } from '../budget/labels.ts';
import { DataTable } from './DataTable.tsx';
import { useTooltip } from './tooltip.tsx';

/** The narrowest the diagram is drawn by default, in pixels, so its labels fit; narrower screens scroll. */
const DEFAULT_MIN_WIDTH = 760;

/** The shortest the diagram is drawn, in pixels. */
const MIN_HEIGHT = 560;

/** The height the diagram allows for each node in its fullest column, in pixels, so labels do not crowd. */
const ROW_HEIGHT = 42;

/** Room above the top node and below the bottom one, in pixels, for half a label's height and more. */
const VERTICAL_MARGIN = 12;

/** Room for the labels left of the sources and right of the last column, in pixels, by default. */
const DEFAULT_LEFT_LABEL_ROOM = 190;
const DEFAULT_RIGHT_LABEL_ROOM = 210;

const NODE_WIDTH = 12;

/** The vertical space between nodes in a column, in pixels, which leaves room for each label. */
const NODE_PADDING = 14;

/** How far a label sits from its node, in pixels. */
const LABEL_GAP = 8;

type NodeDatum = FlowNode;
type LinkDatum = FlowLink & { source: string; target: string; value: number };
type LaidOutNode = SankeyNode<NodeDatum, LinkDatum>;
type LaidOutLink = SankeyLink<NodeDatum, LinkDatum>;

/** What the pointer or keyboard focus is on: a node, a link, or nothing. */
type Highlight = { kind: 'node'; id: string } | { kind: 'link'; key: string } | null;

type FlowDiagramProps = {
  graph: FlowGraph;

  /** What the diagram shows, for screen readers and the table view. */
  label: string;

  /** Whether to light the bands of property tax on housing while nothing is pointed at. */
  shouldHighlightResidential: boolean;

  /** The narrowest the diagram is drawn, in pixels; a diagram with two columns needs less room than three. */
  minWidth?: number;

  /** Room for the labels left of the first column and right of the last, in pixels. */
  leftLabelRoom?: number;
  rightLabelRoom?: number;

  /** Whether each label also shows its node's share of all the money in the diagram, e.g. "69%". */
  shouldShowShares?: boolean;
};

/** A link's identity, from the ids of the nodes it joins. */
function linkKey(link: FlowLink): string {
  return `${link.sourceId}>${link.targetId}`;
}

/** The fill of a node or band: its body's color, or the neutral color for sources. */
function colorOf(body: LevyBody | null): string {
  return body ? `var(--series-${LEVY_BODY_ORDER.indexOf(body) + 1})` : 'var(--flow-source)';
}

export function FlowDiagram({
  graph,
  label,
  shouldHighlightResidential,
  minWidth = DEFAULT_MIN_WIDTH,
  leftLabelRoom = DEFAULT_LEFT_LABEL_ROOM,
  rightLabelRoom = DEFAULT_RIGHT_LABEL_ROOM,
  shouldShowShares = false,
}: FlowDiagramProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(minWidth);
  const [highlight, setHighlight] = useState<Highlight>(null);
  const tooltip = useTooltip();
  const width = Math.max(containerWidth, minWidth);
  const fullestColumn = Math.max(
    ...(['source', 'body', 'use'] as const).map(
      (column) => graph.nodes.filter((node) => node.column === column).length,
    ),
  );
  const height = Math.max(MIN_HEIGHT, fullestColumn * ROW_HEIGHT + 2 * VERTICAL_MARGIN);

  // Fit the diagram to its container's width, down to the narrowest it can be drawn.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => {
    const generator = sankey<NodeDatum, LinkDatum>()
      .nodeId((node) => node.id)
      .nodeWidth(NODE_WIDTH)
      .nodePadding(NODE_PADDING)
      .nodeSort(null)
      .linkSort(null)
      .extent([
        [leftLabelRoom, VERTICAL_MARGIN],
        [width - rightLabelRoom, height - VERTICAL_MARGIN],
      ]);

    return generator({
      nodes: graph.nodes.map((node) => ({ ...node })),
      links: graph.links.map((link) => ({
        ...link,
        source: link.sourceId,
        target: link.targetId,
        value: link.perResident,
      })),
    });
  }, [graph, width, height, leftLabelRoom, rightLabelRoom]);

  const nodeName = (node: string | number | LaidOutNode): string => (typeof node === 'object' ? node.name : '');
  const drawLink = sankeyLinkHorizontal<NodeDatum, LinkDatum>();

  /**
   * How a link is drawn: lit or dimmed by what is pointed at; with nothing pointed at, lit or muted
   * by the residential highlight; otherwise at rest.
   */
  function linkState(link: LaidOutLink): 'lit' | 'dim' | 'muted' | 'rest' {
    if (!highlight) {
      if (shouldHighlightResidential) {
        return isResidentialLink(link) ? 'lit' : 'muted';
      }

      return 'rest';
    }

    const isLit =
      highlight.kind === 'link'
        ? highlight.key === linkKey(link)
        : highlight.id === link.sourceId || highlight.id === link.targetId;

    return isLit ? 'lit' : 'dim';
  }

  return (
    <figure className="flow">
      {containerWidth < minWidth && (
        <p className="flow-scroll-hint" aria-hidden="true">
          Scroll sideways to follow the money →
        </p>
      )}
      <div className="flow-scroll" ref={containerRef}>
        <svg width={width} height={height} role="img" aria-label={label} className="flow-svg">
          <g className="flow-links">
            {layout.links.map((link) => {
              const key = linkKey(link);
              const handlers = tooltip.handlersFor({
                value: `${formatMoney(link.perResident)} per resident`,
                name: `${nodeName(link.source)} → ${nodeName(link.target)}`,
                details: [],
              });

              return (
                <path
                  key={key}
                  d={drawLink(link) ?? undefined}
                  className={`flow-link is-${linkState(link)}`}
                  stroke={colorOf(link.body)}
                  strokeWidth={Math.max(1, link.width ?? 0)}
                  onPointerMove={(event) => {
                    setHighlight({ kind: 'link', key });
                    handlers.onPointerMove(event);
                  }}
                  onPointerLeave={() => {
                    setHighlight(null);
                    handlers.onPointerLeave();
                  }}
                />
              );
            })}
          </g>

          <g className="flow-nodes">
            {layout.nodes.map((node) => {
              const x0 = node.x0 ?? 0;
              const x1 = node.x1 ?? 0;
              const y0 = node.y0 ?? 0;
              const y1 = node.y1 ?? 0;
              const amount = node.value ?? 0;
              const isSource = node.column === 'source';
              const labelX = isSource ? x0 - LABEL_GAP : x1 + LABEL_GAP;
              const share = graph.totalPerResident > 0 ? amount / graph.totalPerResident : 0;
              const handlers = tooltip.handlersFor({
                value: shouldShowShares
                  ? `${formatMoney(amount)} per resident, ${formatPercent(share)} of the total`
                  : `${formatMoney(amount)} per resident`,
                name: node.name,
                details:
                  node.column === 'body'
                    ? [
                        node.description,
                        `${formatPercent(residentialShareOf(graph, node.id))} paid by residential property tax`,
                      ]
                    : [node.description],
              });

              return (
                <g
                  key={node.id}
                  className={[
                    'flow-node',
                    node.column === 'body' ? 'is-body' : '',
                    shouldHighlightResidential && isResidentialSource(node.id) ? 'is-residential' : '',
                  ].join(' ')}
                  tabIndex={0}
                  aria-label={`${node.name}: ${formatMoney(amount)} per resident${shouldShowShares ? `, ${formatPercent(share)} of the total` : ''}`}
                  onPointerMove={(event) => {
                    setHighlight({ kind: 'node', id: node.id });
                    handlers.onPointerMove(event);
                  }}
                  onPointerLeave={() => {
                    setHighlight(null);
                    handlers.onPointerLeave();
                  }}
                  onFocus={(event) => {
                    setHighlight({ kind: 'node', id: node.id });
                    handlers.onFocus(event);
                  }}
                  onBlur={() => {
                    setHighlight(null);
                    handlers.onBlur();
                  }}
                >
                  <rect x={x0} y={y0} width={x1 - x0} height={Math.max(1, y1 - y0)} rx={2} fill={colorOf(node.body)} />
                  <text x={labelX} y={(y0 + y1) / 2} dy="0.35em" textAnchor={isSource ? 'end' : 'start'}>
                    <tspan className="flow-label-name">{node.name}</tspan>
                    <tspan className="flow-label-amount" dx={6}>
                      {formatMoney(amount)}
                    </tspan>
                    {shouldShowShares && (
                      <tspan className="flow-label-share" dx={6}>
                        {formatPercent(share)}
                      </tspan>
                    )}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <DataTable
        caption={`${label}, per resident`}
        headers={['From', 'To', 'Per resident']}
        rows={layout.links.map((link) => [nodeName(link.source), nodeName(link.target), formatMoney(link.perResident)])}
      />

      {tooltip.element}
    </figure>
  );
}
