import { describe, expect, it } from "vitest";
import {
  bodyToEditorHtml,
  bodyToText,
  expandBlocks,
  usedBlocks,
  fillHtmlVariables,
  htmlToText,
  isHtmlBody,
  normalizeStoredBody,
  sanitizeTemplateHtml,
  textToEditorHtml,
} from "./rich-text";

describe("isHtmlBody", () => {
  it("detects editor HTML and keeps legacy text as text", () => {
    expect(isHtmlBody("<p>Hola</p>")).toBe(true);
    expect(isHtmlBody("  <h2>T</h2>")).toBe(true);
    expect(isHtmlBody("Hola {{nombre}}\n\nSaludos")).toBe(false);
    expect(isHtmlBody("<script>alert(1)</script>")).toBe(false);
  });
});

describe("sanitizeTemplateHtml", () => {
  it("keeps allowed formatting", () => {
    const html =
      '<h2 data-align="center">Hi</h2><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s></p>' +
      '<ul><li><p>x</p></li></ul><table><tbody><tr><th colspan="2">h</th></tr><tr><td>a</td><td>b</td></tr></tbody></table>';
    expect(sanitizeTemplateHtml(html)).toBe(html);
  });
  it("drops scripts, handlers, styles and unknown tags", () => {
    expect(
      sanitizeTemplateHtml(
        '<p onclick="x()" style="color:red" class="a">a<script>alert(1)</script><img src=x onerror=alert(1)>b<style>p{}</style><iframe src="//e"></iframe></p>',
      ),
    ).toBe("<p>ab</p>");
  });
  it("only keeps safe links", () => {
    expect(sanitizeTemplateHtml('<p><a href="javascript:alert(1)">x</a></p>')).toBe(
      '<p><a rel="noopener noreferrer nofollow">x</a></p>',
    );
    expect(sanitizeTemplateHtml('<p><a href="jav&#x61;script:alert(1)">x</a></p>')).toBe(
      '<p><a rel="noopener noreferrer nofollow">x</a></p>',
    );
    expect(sanitizeTemplateHtml('<p><a href="{{enlace_evento}}">x</a></p>')).toBe(
      '<p><a rel="noopener noreferrer nofollow">x</a></p>',
    );
    expect(sanitizeTemplateHtml('<p><a href="https://a.com/?q=1&amp;b=2">x</a></p>')).toBe(
      '<p><a href="https://a.com/?q=1&amp;b=2" rel="noopener noreferrer nofollow">x</a></p>',
    );
  });
  it("escapes stray markup and closes unbalanced tags", () => {
    expect(sanitizeTemplateHtml("<p>1 < 2 > 0 & <b>x")).toBe(
      "<p>1 &lt; 2 &gt; 0 &amp; <b>x</b></p>",
    );
    expect(sanitizeTemplateHtml("<p>a</strong></p></div>")).toBe("<p>a</p>");
    expect(sanitizeTemplateHtml('<p title="a>b">x</p>')).toBe("<p>x</p>");
    expect(sanitizeTemplateHtml("<p>x<!-- <script> --></p><p")).toBe("<p>x</p>");
  });
  it("rejects bad attribute values", () => {
    expect(sanitizeTemplateHtml('<p data-align="x;color:red">a</p>')).toBe("<p>a</p>");
    expect(sanitizeTemplateHtml('<p><span data-variable="a&quot;b">v</span></p>')).toBe("<p>v</p>");
  });
  it("adds inline styles and unwraps chips for mail", () => {
    expect(
      sanitizeTemplateHtml(
        '<p data-align="center">Hola <span data-variable="nombre">{{nombre}}</span></p>',
        { email: true },
      ),
    ).toBe('<p style="margin:0 0 16px;text-align:center">Hola {{nombre}}</p>');
  });
});

describe("variables and conversions", () => {
  it("fills values escaped", () => {
    expect(fillHtmlVariables("<p>{{nombre}} {{x}}</p>", { nombre: "<img src=x onerror=1>" })).toBe(
      "<p>&lt;img src=x onerror=1&gt; </p>",
    );
    expect(fillHtmlVariables("<p>{{x}}</p>", {}, (k) => `{{${k}}}`)).toBe("<p>{{x}}</p>");
  });
  it("converts legacy text to editor HTML with chips", () => {
    expect(textToEditorHtml("Hola {{nombre}},\nbienvenida <3\n\nSaludos")).toBe(
      '<p>Hola <span data-variable="nombre">{{nombre}}</span>,<br>bienvenida &lt;3</p><p>Saludos</p>',
    );
    expect(bodyToEditorHtml("<p>Hola {{ nombre }}</p>")).toBe(
      '<p>Hola <span data-variable="nombre">{{nombre}}</span></p>',
    );
    expect(bodyToEditorHtml('<p><span data-variable="nombre">{{nombre}}</span></p>')).toBe(
      '<p><span data-variable="nombre">{{nombre}}</span></p>',
    );
  });
  it("turns HTML into readable text", () => {
    expect(
      htmlToText("<h2>T</h2><p>a<br>b &amp; c</p><ul><li><p>x</p></li><li><p>y</p></li></ul>"),
    ).toBe("T\n\na\nb & c\n\n- x\n\n- y");
    expect(bodyToText("plain {{nombre}}")).toBe("plain {{nombre}}");
  });
  it("normalizes stored bodies", () => {
    expect(normalizeStoredBody("<p></p>")).toBe("");
    expect(normalizeStoredBody('<p onclick="x">a</p>')).toBe("<p>a</p>");
    expect(normalizeStoredBody("texto")).toBe("texto");
  });
});

describe("company blocks and page breaks (B16)", () => {
  it("keeps a valid block empty and unwraps invalid ones", () => {
    expect(sanitizeTemplateHtml('<div data-block="firma">hidden<p>x</p></div><p>a</p>')).toBe(
      '<div data-block="firma"></div><p>a</p>',
    );
    expect(
      sanitizeTemplateHtml('<div data-block="Bad Key" onclick="x" style="y"><p>t</p></div>'),
    ).toBe("<p>t</p>");
    expect(sanitizeTemplateHtml('<div data-block="a<script>">x</div>')).not.toContain("script");
  });

  it("keeps page breaks in documents and drops them (and blocks) in mails", () => {
    expect(sanitizeTemplateHtml("<hr data-page-break><hr>")).toBe("<hr data-page-break><hr>");
    const mail = sanitizeTemplateHtml(
      '<p>a</p><hr data-page-break><div data-block="firma"></div>',
      {
        email: true,
      },
    );
    expect(mail).not.toContain("<div");
    expect(mail).not.toContain("page-break");
    expect(mail).not.toContain("<hr");
  });

  it("expands blocks without recursion", () => {
    expect(
      usedBlocks('<p>a</p><div data-block="firma"></div><div data-block="pie"></div>'),
    ).toEqual(["firma", "pie"]);
    const out = expandBlocks('<div data-block="firma"></div><div data-block="nope"></div>', {
      firma: '<p>Firma</p><div data-block="firma"></div>',
    });
    expect(out).toBe("<p>Firma</p>");
  });

  it("a body with only a block is not empty", () => {
    expect(normalizeStoredBody('<div data-block="firma"></div>')).toBe(
      '<div data-block="firma"></div>',
    );
    expect(isHtmlBody('<div data-block="firma"></div>')).toBe(true);
  });

  it("mail bodies without blocks are unchanged", () => {
    const body =
      '<p data-align="center">Hola <span data-variable="nombre">{{nombre}}</span></p><hr>';
    expect(sanitizeTemplateHtml(body, { email: true })).toBe(
      '<p style="margin:0 0 16px;text-align:center">Hola {{nombre}}</p><hr style="border:0;border-top:1px solid #e5e7eb;margin:16px 0">',
    );
  });
});
