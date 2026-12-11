/**
 * Rich-text editor for mail templates (TipTap / ProseMirror). Loaded lazily by the templates
 * screen: it is only needed in edit mode and keeps ProseMirror out of the main bundle.
 *
 * Output is HTML limited to what `sanitizeTemplateHtml` keeps (the server sanitizes again):
 * alignment is a `data-align` attribute (no inline styles), tables are not resizable (resizing
 * writes widths as styles) and variables are atom chips serialized as
 * `<span data-variable="x">{{x}}</span>`, so `{{x}}` stays in the stored body.
 */
import { useEffect, useState } from "react";
import {
  EditorContent,
  Extension,
  Node,
  mergeAttributes,
  nodeInputRule,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Braces,
  Italic,
  Link2,
  List,
  Lock,
  Puzzle,
  Scissors,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/lib/i18n";
import { bodyToEditorHtml } from "@/lib/email-templates/rich-text";

const ALIGN_TYPES = ["paragraph", "heading"] as const;

/** Paragraph/heading alignment stored as `data-align` (CSP-friendly, mapped to styles in mails). */
const Align = Extension.create({
  name: "align",
  addGlobalAttributes() {
    return [
      {
        types: [...ALIGN_TYPES],
        attributes: {
          align: {
            default: null,
            parseHTML: (el) => {
              const v = el.getAttribute("data-align");
              return v === "center" || v === "right" || v === "justify" ? v : null;
            },
            renderHTML: (attrs) => (attrs.align ? { "data-align": attrs.align } : {}),
          },
        },
      },
    ];
  },
});

/** `{{name}}` as a non-editable chip. */
const Variable = Node.create({
  name: "variable",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      name: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-variable") ?? "",
        renderHTML: (attrs) => ({ "data-variable": attrs.name }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-variable]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { class: "template-variable", contenteditable: "false" }),
      `{{${node.attrs.name as string}}}`,
    ];
  },
  renderText({ node }) {
    return `{{${node.attrs.name as string}}}`;
  },
  addInputRules() {
    return [
      nodeInputRule({
        // No capture group: nodeInputRule would only replace the captured text.
        find: /\{\{[a-z_]{1,40}\}\}$/,
        type: this.type,
        getAttributes: (match) => ({ name: match[0].slice(2, -2) }),
      }),
    ];
  },
});

/**
 * Company block placeholder (B16, decision 33): an atomic `<div data-block="key"></div>` that the
 * mail render and the PDF engine expand. The box shows the block's name (from the editor's
 * `blocks` prop through `data-label`, never stored: the sanitizer drops every other attribute).
 */
const CompanyBlock = Node.create({
  name: "companyBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addOptions() {
    return { labels: {} as Record<string, string>, missing: "" };
  },
  addAttributes() {
    return {
      key: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-block") ?? "",
        renderHTML: (attrs) => ({ "data-block": attrs.key }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-block]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const key = node.attrs.key as string;
    const opts = this.options as { labels: Record<string, string>; missing: string };
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        class: "template-block",
        contenteditable: "false",
        "data-label": opts.labels[key] ?? `${key} ${opts.missing}`.trim(),
      }),
    ];
  },
  renderText({ node }) {
    return `[${node.attrs.key as string}]`;
  },
});

/** Page break for documents (B16, decision 35): `<hr data-page-break>`. */
const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  priority: 1000,
  parseHTML() {
    return [{ tag: "hr[data-page-break]" }];
  },
  renderHTML() {
    return ["hr", { "data-page-break": "", class: "template-page-break" }];
  },
});

export type EditorBlock = { key: string; name: string };
export type VariableGroup = { label: string; variables: readonly string[]; locked?: boolean };

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant={active ? "secondary" : "ghost"}
      className="h-8 w-8"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function LinkButton({ editor }: { editor: Editor }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const apply = () => {
    const value = url.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!value) chain.unsetLink().run();
    else {
      const href = /^(https?:\/\/|mailto:)/i.test(value) ? value : `https://${value}`;
      chain.setLink({ href }).run();
    }
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant={editor.isActive("link") ? "secondary" : "ghost"}
          className="h-8 w-8"
          title={t("templates.editor.toolbar.link")}
          aria-label={t("templates.editor.toolbar.link")}
        >
          <Link2 className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          editor.commands.focus();
        }}
        className="w-72 space-y-2 p-3"
      >
        <Input
          autoFocus
          value={url}
          placeholder={t("templates.editor.toolbar.linkPlaceholder")}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
        />
        <div className="flex justify-end gap-2">
          {editor.isActive("link") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                setOpen(false);
              }}
            >
              {t("templates.editor.toolbar.linkRemove")}
            </Button>
          )}
          <Button size="sm" onClick={apply}>
            {t("templates.editor.toolbar.linkApply")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Toolbar({
  editor,
  variables,
  blocks,
  pageBreaks,
  variableGroups,
}: {
  editor: Editor;
  variables: readonly string[];
  blocks?: readonly EditorBlock[];
  pageBreaks?: boolean;
  variableGroups?: readonly VariableGroup[];
}) {
  const { t } = useT();
  const groups: readonly VariableGroup[] = variableGroups ?? [{ label: "", variables }];
  const insertVariable = (name: string) =>
    editor
      .chain()
      .focus()
      .insertContent([
        { type: "variable", attrs: { name } },
        { type: "text", text: " " },
      ])
      .run();
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      table: e.isActive("table"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      center: e.isActive({ align: "center" }),
      right: e.isActive({ align: "right" }),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const tb = (k: string) => t(`templates.editor.toolbar.${k}`);
  /** Radix returns focus to the trigger on close; keep typing in the editor instead. */
  const keepFocus = (e: Event) => {
    e.preventDefault();
    editor.commands.focus();
  };
  const setAlign = (align: string | null) => {
    const chain = editor.chain().focus();
    for (const type of ALIGN_TYPES) chain.updateAttributes(type, { align });
    chain.run();
  };
  const block = s.h1 ? "heading1" : s.h2 ? "heading2" : s.h3 ? "heading3" : "paragraph";

  return (
    <div
      role="toolbar"
      aria-label={tb("label")}
      className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 p-1"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 min-w-[7.5rem] justify-start"
          >
            {tb(block)}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent onCloseAutoFocus={keepFocus} align="start">
          <DropdownMenuItem onSelect={() => editor.chain().focus().setParagraph().run()}>
            {tb("paragraph")}
          </DropdownMenuItem>
          {([1, 2, 3] as const).map((level) => (
            <DropdownMenuItem
              key={level}
              onSelect={() => editor.chain().focus().setHeading({ level }).run()}
            >
              {tb(`heading${level}`)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-1 h-5 w-px bg-border" />
      <ToolButton
        label={tb("bold")}
        active={s.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label={tb("italic")}
        active={s.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label={tb("underline")}
        active={s.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <UnderlineIcon className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label={tb("strike")}
        active={s.strike}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-border" />
      <ToolButton
        label={tb("bulletList")}
        active={s.bullet}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label={tb("orderedList")}
        active={s.ordered}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label={tb("quote")}
        active={s.quote}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-border" />
      <ToolButton
        label={tb("alignLeft")}
        active={!s.center && !s.right}
        onClick={() => setAlign(null)}
      >
        <AlignLeft className="h-4 w-4" />
      </ToolButton>
      <ToolButton label={tb("alignCenter")} active={s.center} onClick={() => setAlign("center")}>
        <AlignCenter className="h-4 w-4" />
      </ToolButton>
      <ToolButton label={tb("alignRight")} active={s.right} onClick={() => setAlign("right")}>
        <AlignRight className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-border" />
      <LinkButton editor={editor} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant={s.table ? "secondary" : "ghost"}
            className="h-8 w-8"
            title={tb("table")}
            aria-label={tb("table")}
          >
            <TableIcon className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent onCloseAutoFocus={keepFocus} align="start">
          <DropdownMenuItem
            onSelect={() =>
              editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()
            }
          >
            {tb("insertTable")}
          </DropdownMenuItem>
          {s.table && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => editor.chain().focus().addRowAfter().run()}>
                {tb("addRow")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => editor.chain().focus().addColumnAfter().run()}>
                {tb("addColumn")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => editor.chain().focus().deleteRow().run()}>
                {tb("deleteRow")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => editor.chain().focus().deleteColumn().run()}>
                {tb("deleteColumn")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onSelect={() => editor.chain().focus().deleteTable().run()}
              >
                {tb("deleteTable")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ToolButton
        label={tb("divider")}
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      >
        <Minus className="h-4 w-4" />
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-border" />
      <ToolButton
        label={tb("undo")}
        disabled={!s.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label={tb("redo")}
        disabled={!s.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 className="h-4 w-4" />
      </ToolButton>
      {pageBreaks && (
        <ToolButton
          label={tb("pageBreak")}
          onClick={() => editor.chain().focus().insertContent({ type: "pageBreak" }).run()}
        >
          <Scissors className="h-4 w-4" />
        </ToolButton>
      )}
      <div className="ml-auto flex items-center gap-1">
        {blocks && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5">
                <Puzzle className="h-3.5 w-3.5" /> {tb("block")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              onCloseAutoFocus={keepFocus}
              align="end"
              className="max-h-72 overflow-y-auto"
            >
              {blocks.length === 0 && (
                <DropdownMenuItem disabled>{tb("noBlocks")}</DropdownMenuItem>
              )}
              {blocks.map((b) => (
                <DropdownMenuItem
                  key={b.key}
                  onSelect={() =>
                    editor
                      .chain()
                      .focus()
                      .insertContent({ type: "companyBlock", attrs: { key: b.key } })
                      .run()
                  }
                >
                  {b.name} <code className="ml-2 text-xs text-muted-foreground">{b.key}</code>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5">
              <Braces className="h-3.5 w-3.5" /> {tb("variable")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            onCloseAutoFocus={keepFocus}
            align="end"
            className="max-h-72 overflow-y-auto"
          >
            {groups.map((g, i) => (
              <div key={g.label || i}>
                {i > 0 && <DropdownMenuSeparator />}
                {g.label && (
                  <div className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-muted-foreground">
                    {g.locked && <Lock className="h-3 w-3" aria-hidden />}
                    {g.label}
                  </div>
                )}
                {g.variables.map((name) => (
                  <DropdownMenuItem key={name} onSelect={() => insertVariable(name)}>
                    <code className="text-xs">{`{{${name}}}`}</code>
                    {g.locked && <Lock className="ml-auto h-3 w-3 text-muted-foreground" />}
                  </DropdownMenuItem>
                ))}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export default function RichTemplateEditor({
  value,
  onChange,
  variables,
  ariaLabel,
  required,
  blocks,
  pageBreaks,
  variableGroups,
}: {
  /** Stored body (rich HTML or legacy plain text); read on mount only. */
  value: string;
  onChange: (html: string) => void;
  variables: readonly string[];
  ariaLabel: string;
  /** Exposes aria-required (a contenteditable cannot be the target of a label's htmlFor). */
  required?: boolean;
  /** Company blocks that can be inserted (B16); omitted → no block menu. */
  blocks?: readonly EditorBlock[];
  /** Offer page breaks (documents only). */
  pageBreaks?: boolean;
  /** Variables grouped by class (locked = sensitive); replaces the flat list in the menu. */
  variableGroups?: readonly VariableGroup[];
}) {
  const { t } = useT();
  const labels = Object.fromEntries((blocks ?? []).map((b) => [b.key, b.name]));
  const editor = useEditor({
    immediatelyRender: false,
    injectCSS: false,
    extensions: [
      StarterKit.configure({
        code: false,
        codeBlock: false,
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          protocols: ["mailto"],
          defaultProtocol: "https",
          HTMLAttributes: { rel: "noopener noreferrer nofollow", target: null },
        },
      }),
      TableKit.configure({ table: { resizable: false } }),
      Align,
      Variable,
      CompanyBlock.configure({ labels, missing: t("templates.editor.blockMissing") }),
      PageBreak,
    ],
    content: bodyToEditorHtml(value),
    editorProps: {
      attributes: {
        class:
          "template-content tiptap-editor min-h-[16rem] px-4 py-3 text-sm leading-relaxed focus:outline-none",
        "aria-label": ariaLabel,
        "aria-multiline": "true",
        ...(required ? { "aria-required": "true" } : {}),
        role: "textbox",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  // Emit once so a legacy plain-text body becomes HTML in the draft as soon as it is edited.
  useEffect(() => {
    if (editor) onChange(editor.getHTML());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  if (!editor) return <div className="min-h-[19rem] rounded-lg border border-border bg-muted/20" />;
  return (
    <div className="overflow-hidden rounded-lg border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
      <Toolbar
        editor={editor}
        variables={variables}
        blocks={blocks}
        pageBreaks={pageBreaks}
        variableGroups={variableGroups}
      />
      <div className="max-h-[50vh] overflow-y-auto">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
