/**
 * Renders the safe Markdown subset of company news as React elements (never innerHTML): text is
 * escaped by React and links were already limited to http(s)/mailto by the parser.
 */
import { Fragment, useMemo, type ReactNode } from "react";
import { parseMarkdown, type Inline } from "@/lib/news/markdown";
import { cn } from "@/lib/utils";

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case "text":
        return <Fragment key={i}>{n.text}</Fragment>;
      case "br":
        return <br key={i} />;
      case "code":
        return (
          <code key={i} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">
            {n.text}
          </code>
        );
      case "strong":
        return <strong key={i}>{renderInline(n.children)}</strong>;
      case "em":
        return <em key={i}>{renderInline(n.children)}</em>;
      case "link":
        return (
          <a
            key={i}
            href={n.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="font-medium text-primary underline underline-offset-2"
          >
            {renderInline(n.children)}
          </a>
        );
    }
  });
}

export function SafeMarkdown({ source, className }: { source: string; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  return (
    <div className={cn("space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere]", className)}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading": {
            const Tag = `h${b.level + 1}` as "h3" | "h4" | "h5";
            return (
              <Tag key={i} className={b.level === 2 ? "text-base font-semibold" : "font-semibold"}>
                {renderInline(b.children)}
              </Tag>
            );
          }
          case "list": {
            const List = b.ordered ? "ol" : "ul";
            return (
              <List
                key={i}
                className={cn("space-y-1 pl-5", b.ordered ? "list-decimal" : "list-disc")}
              >
                {b.items.map((item, j) => (
                  <li key={j}>{renderInline(item)}</li>
                ))}
              </List>
            );
          }
          case "quote":
            return (
              <blockquote key={i} className="border-l-2 border-border pl-3 text-muted-foreground">
                {renderInline(b.children)}
              </blockquote>
            );
          case "paragraph":
            return <p key={i}>{renderInline(b.children)}</p>;
        }
      })}
    </div>
  );
}
