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
 * By default the diagram needs about 760 pixels of width for its labels, set on one line beside each
 * node. On a narrow screen, such as a phone's, it switches to a compact layout instead: each label
 * wraps onto several short lines, with the amount on a line of its own, and the nodes are spaced
 * further apart to make room. That uses the screen's height rather than its width, so the diagram
 * fits without scrolling sideways. Only if the screen is narrower still does it scroll.
 */

import { sankey, type SankeyLink, type SankeyNode } from 'd3-sankey';
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';

import {
  isResidentialLink,
  isResidentialSource,
  residentialShareOf,
  type FlowGraph,
  type FlowLink,
  type FlowNode,
} from '../budget/flows.ts';
import { formatMoney, formatPercent, colorOfBody, type LocalBody } from '../budget/labels.ts';
import { DataTable } from './DataTable.tsx';
import { wrapWords } from './wrapWords.ts';
import { useTooltip } from './tooltip.tsx';

/** The narrowest the diagram is drawn by default, in pixels, so its labels fit; narrower screens scroll. */
const DEFAULT_MIN_WIDTH = 760;

/** The shortest the diagram is drawn, in pixels. */
const MIN_HEIGHT = 560;

/** The height the diagram allows for each node in its fullest column, in pixels, so labels do not crowd. */
const ROW_HEIGHT = 42;

/** Room above the top node and below the bottom one, in pixels, for half a label's height and more. */
const VERTICAL_MARGIN = 12;

/** The same in the compact layout, whose labels are up to three lines high. */
const COMPACT_VERTICAL_MARGIN = 24;

/** Room for the labels left of the sources and right of the last column, in pixels, by default. */
const DEFAULT_LEFT_LABEL_ROOM = 190;
const DEFAULT_RIGHT_LABEL_ROOM = 210;

const NODE_WIDTH = 12;

/** The vertical space between nodes in a column, in pixels, which leaves room for each label. */
const NODE_PADDING = 14;

/** How far a label sits from its node, in pixels. */
const LABEL_GAP = 8;

/** The container width, in pixels, below which the diagram uses its compact layout with wrapped labels. */
const COMPACT_BELOW = 600;

/** The narrowest the compact layout is drawn, in pixels; narrower screens scroll. */
const COMPACT_MIN_WIDTH = 300;

/** Room for the wrapped labels in the compact layout, in pixels, left of the sources and right of the last column. */
const COMPACT_LEFT_LABEL_ROOM = 124;
const COMPACT_RIGHT_LABEL_ROOM = 84;

/** The most characters on one line of a wrapped label in the compact layout, for the left and right columns. */
const COMPACT_LEFT_LINE_CHARACTERS = 17;
const COMPACT_RIGHT_LINE_CHARACTERS = 12;

/**
 * The most characters in an amount that has its share on the same line of a wrapped label, as in "$9,999". A longer
 * one, as in a shore town with few residents, has its share on the line below.
 */
const COMPACT_AMOUNT_CHARACTERS = 6;

/** The height of one line of a wrapped label, in pixels. */
const COMPACT_LINE_HEIGHT = 14;

/**
 * The vertical space between nodes in the compact layout, in pixels: enough for two neighbouring labels
 * of up to three lines each, centered on small nodes, not to overlap.
 */
const COMPACT_NODE_PADDING = 42;

/** The height the compact layout allows for each node in its fullest column, in pixels. */
const COMPACT_ROW_HEIGHT = 64;

type NodeDatum = FlowNode;
type LinkDatum = FlowLink & { source: string; target: string; value: number };
type LaidOutNode = SankeyNode<NodeDatum, LinkDatum>;
type LaidOutLink = SankeyLink<NodeDatum, LinkDatum>;

/** The space between an amount and its share on the same line of a wrapped label, in pixels. */
const SHARE_GAP = 5;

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

  /**
   * Called when a node is tapped, clicked, or chosen with Enter or Space, with the node's id and its
   * element. Without it, nodes are not selectable.
   */
  onSelectNode?: (nodeId: string, element: SVGGElement) => void;

  /** The id of the node shown as selected, if any. */
  selectedNodeId?: string | null;
};

/** A link's identity, from the ids of the nodes it joins. */
function linkKey(link: FlowLink): string {
  return `${link.sourceId}>${link.targetId}`;
}

/** The fill of a node or band: its body's color, or the neutral color for sources. */
function colorOf(body: LocalBody | null): string {
  return body ? colorOfBody(body) : 'var(--flow-source)';
}

/**
 * The outline of a band, as an SVG path: two curves, from the top and the bottom of where it leaves its
 * source to where it reaches its target.
 *
 * It is a filled shape rather than a thick line, because a thick line that climbs steeply between two close
 * columns, as a large band does on a phone, spreads out past the nodes at both ends.
 */
function bandPath(link: LaidOutLink): string {
  // The layout has replaced each end's id with its node.
  const [source, target] = [link.source, link.target] as [LaidOutNode, LaidOutNode];
  const [startX, endX] = [source.x1 ?? 0, target.x0 ?? 0];
  const middleX = (startX + endX) / 2;
  const halfWidth = Math.max(1, link.width ?? 0) / 2;
  const [startY, endY] = [link.y0 ?? 0, link.y1 ?? 0];

  return [
    `M${startX},${startY - halfWidth}`,
    `C${middleX},${startY - halfWidth} ${middleX},${endY - halfWidth} ${endX},${endY - halfWidth}`,
    `V${endY + halfWidth}`,
    `C${middleX},${endY + halfWidth} ${middleX},${startY + halfWidth} ${startX},${startY + halfWidth}`,
    'Z',
  ].join('');
}

export function FlowDiagram({
  graph,
  label,
  shouldHighlightResidential,
  minWidth = DEFAULT_MIN_WIDTH,
  leftLabelRoom = DEFAULT_LEFT_LABEL_ROOM,
  rightLabelRoom = DEFAULT_RIGHT_LABEL_ROOM,
  shouldShowShares = false,
  onSelectNode,
  selectedNodeId = null,
}: FlowDiagramProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(minWidth);
  const [highlight, setHighlight] = useState<Highlight>(null);
  const tooltip = useTooltip();
  const isCompact = containerWidth < COMPACT_BELOW;
  const narrowest = isCompact ? COMPACT_MIN_WIDTH : minWidth;
  const width = Math.max(containerWidth, narrowest);
  const leftRoom = isCompact ? COMPACT_LEFT_LABEL_ROOM : leftLabelRoom;
  const rightRoom = isCompact ? COMPACT_RIGHT_LABEL_ROOM : rightLabelRoom;
  const verticalMargin = isCompact ? COMPACT_VERTICAL_MARGIN : VERTICAL_MARGIN;
  const fullestColumn = Math.max(
    ...(['source', 'body', 'use'] as const).map(
      (column) => graph.nodes.filter((node) => node.column === column).length,
    ),
  );
  const height = Math.max(
    MIN_HEIGHT,
    fullestColumn * (isCompact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT) + 2 * verticalMargin,
  );

  // Fit the diagram to its container's width, down to the narrowest it can be drawn. The first measurement is made
  // at once, so that the browser never draws the diagram at a height it is about to change.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    setContainerWidth(container.clientWidth);
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  const layout = useMemo(() => {
    const generator = sankey<NodeDatum, LinkDatum>()
      .nodeId((node) => node.id)
      .nodeWidth(NODE_WIDTH)
      .nodePadding(isCompact ? COMPACT_NODE_PADDING : NODE_PADDING)
      .nodeSort(null)
      .linkSort(null)
      .extent([
        [leftRoom, verticalMargin],
        [width - rightRoom, height - verticalMargin],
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
  }, [graph, width, height, leftRoom, rightRoom, verticalMargin, isCompact]);

  const nodeName = (node: string | number | LaidOutNode): string => (typeof node === 'object' ? node.name : '');

  /** Chooses a node with Enter or Space, as a button does. */
  function handleNodeKeyDown(event: KeyboardEvent<SVGGElement>, nodeId: string): void {
    if (onSelectNode && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onSelectNode(nodeId, event.currentTarget);
    }
  }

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
      {containerWidth < narrowest && (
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
                  d={bandPath(link)}
                  className={`flow-link is-${linkState(link)}`}
                  fill={colorOf(link.body)}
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
              const handlers = tooltip.handlersFor(
                {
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
                },
                { isSelectable: onSelectNode !== undefined },
              );

              return (
                <g
                  key={node.id}
                  className={[
                    'flow-node',
                    node.column === 'body' ? 'is-body' : '',
                    shouldHighlightResidential && isResidentialSource(node.id) ? 'is-residential' : '',
                    onSelectNode ? 'is-selectable' : '',
                    selectedNodeId === node.id ? 'is-selected' : '',
                  ].join(' ')}
                  tabIndex={0}
                  role={onSelectNode ? 'button' : undefined}
                  aria-pressed={onSelectNode ? selectedNodeId === node.id : undefined}
                  onClick={onSelectNode ? (event) => onSelectNode(node.id, event.currentTarget) : undefined}
                  onKeyDown={(event) => handleNodeKeyDown(event, node.id)}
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
                  {isCompact ? (
                    <CompactLabel
                      x={labelX}
                      centerY={(y0 + y1) / 2}
                      anchor={isSource ? 'end' : 'start'}
                      nameLines={wrapWords(
                        node.name,
                        isSource ? COMPACT_LEFT_LINE_CHARACTERS : COMPACT_RIGHT_LINE_CHARACTERS,
                      )}
                      amount={formatMoney(amount)}
                      share={shouldShowShares ? formatPercent(share) : null}
                    />
                  ) : (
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
                  )}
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

type CompactLabelProps = {
  /** Where the label's lines start or end, beside the node, in pixels. */
  x: number;

  /** The node's vertical center, in pixels, which the label's lines are centered on. */
  centerY: number;

  /** Which side of `x` the lines sit on: `end` for labels left of their node, `start` for right. */
  anchor: 'start' | 'end';

  /** The node's name, already wrapped into lines. */
  nameLines: string[];

  /** The node's amount, formatted, and its share of the total, if shown. */
  amount: string;
  share: string | null;
};

/** A node's label in the compact layout: its name on one or more lines, then its amount on a line of its own, with its share. */
function CompactLabel({ x, centerY, anchor, nameLines, amount, share }: CompactLabelProps): ReactElement {
  const isShareOnOwnLine = share !== null && amount.length > COMPACT_AMOUNT_CHARACTERS;
  const lineCount = nameLines.length + (isShareOnOwnLine ? 2 : 1);
  const firstLineY = centerY - ((lineCount - 1) * COMPACT_LINE_HEIGHT) / 2;

  return (
    <text x={x} y={firstLineY} textAnchor={anchor}>
      {nameLines.map((line, index) => (
        <tspan key={line} className="flow-label-name" x={x} dy={index === 0 ? '0.35em' : COMPACT_LINE_HEIGHT}>
          {line}
        </tspan>
      ))}
      <tspan className="flow-label-amount" x={x} dy={COMPACT_LINE_HEIGHT}>
        {amount}
      </tspan>
      {share && (
        <tspan
          className="flow-label-share"
          {...(isShareOnOwnLine ? { x, dy: COMPACT_LINE_HEIGHT } : { dx: SHARE_GAP })}
        >
          {share}
        </tspan>
      )}
    </text>
  );
}
