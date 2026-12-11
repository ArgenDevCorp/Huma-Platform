import { describe, expect, it } from "vitest";
import { markdownExcerpt, parseInline, parseMarkdown, safeHref } from "./markdown";
import { canManageNews, toCompanyPosts } from "./types";

describe("safeHref", () => {
  it("keeps http(s) and mailto", () => {
    expect(safeHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeHref("http://example.com")).toBe("http://example.com/");
    expect(safeHref("mailto:rrhh@example.com")).toBe("mailto:rrhh@example.com");
  });
  it("drops every other scheme and relative targets", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      " javascript:alert(1)",
      "data:text/html,<b>",
      "vbscript:x",
      "/dashboard",
      "//evil.com",
      'https://a.com/"onmouseover=x',
      "https://a b.com",
    ]) {
      expect(safeHref(bad)).toBeNull();
    }
  });
});

describe("parseInline", () => {
  it("parses bold, italic, code and links", () => {
    expect(parseInline("**hola** *che* `x` [web](https://a.com)")).toEqual([
      { type: "strong", children: [{ type: "text", text: "hola" }] },
      { type: "text", text: " " },
      { type: "em", children: [{ type: "text", text: "che" }] },
      { type: "text", text: " " },
      { type: "code", text: "x" },
      { type: "text", text: " " },
      { type: "link", href: "https://a.com/", children: [{ type: "text", text: "web" }] },
    ]);
  });
  it("keeps raw HTML as literal text", () => {
    expect(parseInline("<script>alert(1)</script>")).toEqual([
      { type: "text", text: "<script>alert(1)</script>" },
    ]);
  });
  it("turns unsafe links into their label", () => {
    expect(parseInline("[click](javascript:alert(1))")).toEqual([{ type: "text", text: "click)" }]);
    const nodes = parseInline("[click](javascript:alert)");
    expect(nodes).toEqual([{ type: "text", text: "click" }]);
    expect(JSON.stringify(nodes)).not.toContain("javascript");
  });
  it("leaves unmatched markers and snake_case alone", () => {
    expect(parseInline("2 * 3 y snake_case_name")).toEqual([
      { type: "text", text: "2 * 3 y snake_case_name" },
    ]);
    expect(parseInline("**sin cierre")).toEqual([{ type: "text", text: "**sin cierre" }]);
  });
  it("supports escapes and line breaks", () => {
    expect(parseInline("\\*literal\\*\nnueva")).toEqual([
      { type: "text", text: "*literal*" },
      { type: "br" },
      { type: "text", text: "nueva" },
    ]);
  });
  it("bounds nesting", () => {
    const deep = "**".repeat(20) + "x" + "**".repeat(20);
    expect(() => parseInline(deep)).not.toThrow();
  });
});

describe("parseMarkdown", () => {
  it("parses headings, lists, quotes and paragraphs", () => {
    const blocks = parseMarkdown(
      "# Título\n\nPrimera línea\nsegunda\n\n- uno\n- dos\n\n1. a\n2. b\n\n> cita",
    );
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "list", "list", "quote"]);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 2 });
    expect(blocks[1]).toMatchObject({
      children: [
        { type: "text", text: "Primera línea" },
        { type: "br" },
        { type: "text", text: "segunda" },
      ],
    });
    expect(blocks[2]).toMatchObject({
      ordered: false,
      items: [[{ text: "uno" }], [{ text: "dos" }]],
    });
    expect(blocks[3]).toMatchObject({ ordered: true });
  });
  it("handles CRLF and empty input", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown("a\r\n\r\nb")).toHaveLength(2);
  });
});

describe("markdownExcerpt", () => {
  it("strips markup and truncates", () => {
    expect(markdownExcerpt("# Hola\n\n**Equipo** [web](https://a.com)")).toBe("Hola Equipo web");
    expect(markdownExcerpt("x".repeat(300), 10)).toHaveLength(10);
  });
});

describe("posts", () => {
  it("parses posts defensively", () => {
    expect(
      toCompanyPosts([{ id: "1", title: "T", body: "B", pinned: true }, { title: "no id" }, null]),
    ).toEqual([
      {
        id: "1",
        title: "T",
        body: "B",
        pinned: true,
        publishedAt: null,
        createdAt: null,
        updatedAt: null,
      },
    ]);
    expect(toCompanyPosts("nope")).toEqual([]);
  });
  it("lets owners, admins and Inicio edit manage news", () => {
    expect(canManageNews(true, "none")).toBe(true);
    expect(canManageNews(false, "edit")).toBe(true);
    expect(canManageNews(false, "view")).toBe(false);
    expect(canManageNews(false, undefined)).toBe(false);
  });
});
