import { useRef, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Download } from "lucide-react";
import { useT, type TranslateVars } from "@/lib/i18n";
import { toCsv } from "@/lib/csv";
import { inlineCssVars } from "@/lib/svg-export";
import { InfoHint } from "@/components/info-hint";

type Props = {
  title: string;
  subtitle?: string;
  data?: Array<Record<string, unknown>>;
  filename?: string;
  className?: string;
  headerExtra?: ReactNode;
  /** "?" explanation (i18n keys of its paragraphs). */
  info?: { keys: string[]; vars?: TranslateVars };
  /** False when the content is not an SVG chart (no PNG / SVG download). */
  image?: boolean;
  children: ReactNode;
};

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCSV(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  return toCsv([cols, ...rows.map((r) => cols.map((c) => r[c]))]);
}

export function ChartCard({
  title,
  subtitle,
  data,
  filename = "chart",
  className,
  headerExtra,
  info,
  image = true,
  children,
}: Props) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const getSvg = () =>
    ref.current?.querySelector("svg.recharts-surface, svg") as SVGSVGElement | null;

  /**
   * Standalone markup of the chart: the theme variables it uses on screen are replaced by their
   * current values (a downloaded file has no stylesheet), data labels included.
   */
  const serialize = (svg: SVGSVGElement) => {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const styles = getComputedStyle(svg);
    clone.setAttribute("font-family", styles.fontFamily);
    return inlineCssVars(new XMLSerializer().serializeToString(clone), (name) =>
      styles.getPropertyValue(name),
    );
  };

  const downloadSVG = () => {
    const svg = getSvg();
    if (!svg) return;
    download(
      `${filename}.svg`,
      new Blob([serialize(svg)], { type: "image/svg+xml;charset=utf-8" }),
    );
  };

  const downloadPNG = () => {
    const svg = getSvg();
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const str = serialize(svg);
    // Same background as the card, so the labels keep their contrast in the dark theme too.
    const background = cardRef.current
      ? getComputedStyle(cardRef.current).backgroundColor
      : "#ffffff";
    const img = new Image();
    const blob = new Blob([str], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = rect.width * scale;
      canvas.height = rect.height * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => b && download(`${filename}.png`, b), "image/png");
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const downloadCSV = () => {
    if (!data?.length) return;
    download(`${filename}.csv`, new Blob([toCSV(data)], { type: "text/csv;charset=utf-8" }));
  };

  return (
    <Card ref={cardRef} className={`p-5 break-inside-avoid ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <h3 className="font-semibold">{title}</h3>
            {info && <InfoHint title={title} textKeys={info.keys} vars={info.vars} />}
          </div>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 print:hidden" data-report-hide>
          {headerExtra}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={t("analytics.chartCard.download")}
              >
                <Download className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {image && (
                <>
                  <DropdownMenuItem onClick={downloadPNG}>
                    {t("analytics.chartCard.png")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={downloadSVG}>
                    {t("analytics.chartCard.svg")}
                  </DropdownMenuItem>
                </>
              )}
              {data && (
                <DropdownMenuItem onClick={downloadCSV}>
                  {t("analytics.chartCard.csv")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div ref={ref} className="mt-4">
        {children}
      </div>
    </Card>
  );
}
