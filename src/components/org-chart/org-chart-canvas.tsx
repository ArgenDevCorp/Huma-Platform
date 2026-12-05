/**
 * Zoom and pan surface for the org chart: plain HTML nodes over an SVG of edges, moved with one
 * CSS transform. Wheel zooms around the pointer, drag pans (a small threshold keeps clicks on
 * nodes working), and the keyboard pans (arrows), zooms (+/-) and fits (0).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import type { Layout } from "@/lib/org-chart/tree";
import { NODE_HEIGHT, NODE_WIDTH, OrgChartNode } from "./org-chart-node";

type View = { x: number; y: number; k: number };

const MIN_K = 0.2;
const MAX_K = 2;
const PAD = 32;
const DRAG_THRESHOLD = 4;

const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

type Props = {
  layout: Layout;
  dimmed: ReadonlySet<string>;
  highlightId: string | null;
  /** Changes every time the canvas should center on `highlightId`. */
  centerNonce: number;
  /** Changes every time the canvas should fit the whole layout. */
  fitNonce: number;
  canOpen: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
};

export function OrgChartCanvas({
  layout,
  dimmed,
  highlightId,
  centerNonce,
  fitNonce,
  canOpen,
  onOpen,
  onToggle,
}: Props) {
  const { t } = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: PAD, y: PAD, k: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(
    null,
  );
  const suppressClick = useRef(false);

  const size = () => {
    const el = boxRef.current;
    return { w: el?.clientWidth ?? 800, h: el?.clientHeight ?? 600 };
  };

  const fit = useCallback(() => {
    const { w, h } = size();
    if (!layout.width || !layout.height) return setView({ x: PAD, y: PAD, k: 1 });
    const k = clampK(Math.min(1, (w - PAD * 2) / layout.width, (h - PAD * 2) / layout.height));
    setView({ k, x: (w - layout.width * k) / 2, y: PAD });
  }, [layout.width, layout.height]);

  const zoomBy = useCallback((factor: number, cx?: number, cy?: number) => {
    const { w, h } = size();
    const px = cx ?? w / 2;
    const py = cy ?? h / 2;
    setView((v) => {
      const k = clampK(v.k * factor);
      const r = k / v.k;
      return { k, x: px - (px - v.x) * r, y: py - (py - v.y) * r };
    });
  }, []);

  // Fit on mount and whenever asked.
  useLayoutEffect(() => {
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitNonce]);

  // Center on the highlighted person when asked (search, deep link).
  useEffect(() => {
    if (!highlightId) return;
    const p = layout.pos.get(highlightId);
    if (!p) return;
    const { w, h } = size();
    setView((v) => {
      const k = Math.max(v.k, 0.8);
      return {
        k,
        x: w / 2 - (p.x + NODE_WIDTH / 2) * k,
        y: h / 2 - (p.y + NODE_HEIGHT / 2) * k,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerNonce]);

  // Native wheel listener: React's onWheel is passive and cannot prevent page scroll.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // A drag released outside the box fires no click; never let it swallow the next one.
    suppressClick.current = false;
    const v = viewRef.current;
    drag.current = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!d.moved) {
      d.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const onPointerUp = () => {
    suppressClick.current = drag.current?.moved ?? false;
    drag.current = null;
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (suppressClick.current) {
      e.stopPropagation();
      e.preventDefault();
      suppressClick.current = false;
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const step = 60;
    const pan = (dx: number, dy: number) => setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    switch (e.key) {
      case "ArrowLeft":
        pan(step, 0);
        break;
      case "ArrowRight":
        pan(-step, 0);
        break;
      case "ArrowUp":
        pan(0, step);
        break;
      case "ArrowDown":
        pan(0, -step);
        break;
      case "+":
      case "=":
        zoomBy(1.2);
        break;
      case "-":
        zoomBy(1 / 1.2);
        break;
      case "0":
        fit();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <div className="relative">
      <div
        ref={boxRef}
        role="group"
        tabIndex={0}
        aria-label={t("orgChart.canvasLabel")}
        aria-describedby="org-chart-help"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={onClickCapture}
        className="relative h-[70vh] min-h-[420px] cursor-grab touch-none select-none overflow-hidden rounded-md border border-border bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing"
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            width: layout.width,
            height: layout.height,
          }}
        >
          <svg
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 overflow-visible"
            width={layout.width}
            height={layout.height}
          >
            {layout.edges.map((e) => {
              const a = layout.pos.get(e.from)!;
              const b = layout.pos.get(e.to)!;
              const x1 = a.x + NODE_WIDTH / 2;
              const y1 = a.y + NODE_HEIGHT;
              const x2 = b.x + NODE_WIDTH / 2;
              const y2 = b.y;
              const my = (y1 + y2) / 2;
              return (
                <path
                  key={`${e.from}-${e.to}`}
                  d={`M${x1},${y1} V${my} H${x2} V${y2}`}
                  fill="none"
                  className="stroke-border"
                  strokeWidth={1.5}
                  opacity={dimmed.has(e.to) ? 0.5 : 1}
                />
              );
            })}
          </svg>
          {layout.nodes.map((n) => (
            <OrgChartNode
              key={n.node.person.id}
              item={n}
              dimmed={dimmed.has(n.node.person.id)}
              highlighted={n.node.person.id === highlightId}
              canOpen={canOpen}
              onOpen={onOpen}
              onToggle={onToggle}
            />
          ))}
        </div>
      </div>
      <div className="absolute right-3 top-3 flex flex-col gap-1">
        <Button
          type="button"
          size="icon"
          variant="outline"
          onClick={() => zoomBy(1.2)}
          aria-label={t("orgChart.controls.zoomIn")}
          title={t("orgChart.controls.zoomIn")}
        >
          <Plus className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="outline"
          onClick={() => zoomBy(1 / 1.2)}
          aria-label={t("orgChart.controls.zoomOut")}
          title={t("orgChart.controls.zoomOut")}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="outline"
          onClick={fit}
          aria-label={t("orgChart.controls.fit")}
          title={t("orgChart.controls.fit")}
        >
          <Maximize className="h-4 w-4" />
        </Button>
      </div>
      <p id="org-chart-help" className="mt-2 text-xs text-muted-foreground">
        {t("orgChart.controls.help")}
      </p>
    </div>
  );
}
