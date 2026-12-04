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
import { useT } from "@/lib/i18n";

type Props = {
  title: string;
  subtitle?: string;
  data?: Array<Record<string, unknown>>;
  filename?: string;
  className?: string;
  headerExtra?: ReactNode;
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
  const head = cols.join(",");
  const body = rows
    .map((r) =>
      cols
        .map((c) => {
          const v = r[c];
          const s = v == null ? "" : String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");
  return head + "\n" + body;
}

export function ChartCard({
  title,
  subtitle,
  data,
  filename = "chart",
  className,
  headerExtra,
  children,
}: Props) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);

  const getSvg = () => ref.current?.querySelector("svg") as SVGSVGElement | null;

  const downloadSVG = () => {
    const svg = getSvg();
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const str = new XMLSerializer().serializeToString(clone);
    download(`${filename}.svg`, new Blob([str], { type: "image/svg+xml;charset=utf-8" }));
  };

  const downloadPNG = () => {
    const svg = getSvg();
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const str = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const blob = new Blob([str], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = rect.width * scale;
      canvas.height = rect.height * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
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
    <Card className={`p-5 ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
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
              <DropdownMenuItem onClick={downloadPNG}>
                {t("analytics.chartCard.png")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={downloadSVG}>
                {t("analytics.chartCard.svg")}
              </DropdownMenuItem>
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
