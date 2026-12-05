import { useMemo } from "react";
import {
  fillHtmlVariables,
  isHtmlBody,
  sanitizeTemplateHtml,
} from "@/lib/email-templates/rich-text";
import { fillVariables } from "@/lib/email-templates/variables";

/**
 * A template body as the recipient will see it: rich bodies are sanitized (allowlist) and
 * rendered as HTML, legacy plain-text bodies keep their line breaks. Variables without a value
 * stay visible as `{{name}}`.
 */
export function TemplateBodyPreview({
  body,
  values,
  className = "",
}: {
  body: string;
  values: Record<string, string>;
  className?: string;
}) {
  const html = useMemo(
    () =>
      isHtmlBody(body)
        ? fillHtmlVariables(
            // Filled chips become plain text; variables without a value stay as chips.
            sanitizeTemplateHtml(body).replace(
              /<span data-variable="([a-z_]+)">\{\{\1\}\}<\/span>/g,
              (chip, k: string) => (values[k] ? `{{${k}}}` : chip),
            ),
            values,
            (k) => `{{${k}}}`,
          )
        : null,
    [body, values],
  );
  if (html === null) {
    return (
      <pre className={`whitespace-pre-wrap font-sans text-sm leading-relaxed ${className}`}>
        {fillVariables(body, values)}
      </pre>
    );
  }
  return (
    <div
      className={`template-content text-sm leading-relaxed ${className}`}
      // Sanitized by `sanitizeTemplateHtml` (tag/attribute allowlist, values escaped).
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
