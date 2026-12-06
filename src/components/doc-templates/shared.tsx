/** Small helpers shared by the document-template screens (B16 T7). */
import { DOC_VARIABLES, BLOCK_VARIABLES } from "@/lib/doc-templates/variables";
import { docTemplateErrorCode } from "@/lib/doc-templates/types";
import type { CustomField } from "@/lib/doc-templates/types";
import type { VariableGroup } from "@/components/templates/rich-template-editor";

type T = (key: string, vars?: Record<string, string | number>) => string;

/** i18n text of a rejected server function. */
export function docErrorText(t: T, error: unknown, vars?: Record<string, string | number>): string {
  const code = docTemplateErrorCode(error);
  return t(`docTemplates.errors.${code}`, vars ?? { chars: "" });
}

/** Variable groups for the document editor (sensitive ones locked). */
export function docVariableGroups(t: T, fields: readonly CustomField[]): VariableGroup[] {
  const groups: VariableGroup[] = [
    { label: t("docTemplates.variables.groups.basic"), variables: DOC_VARIABLES.basic },
    { label: t("docTemplates.variables.groups.personal"), variables: DOC_VARIABLES.personal },
    {
      label: t("docTemplates.variables.groups.sensitive"),
      variables: DOC_VARIABLES.sensitive,
      locked: true,
    },
  ];
  if (fields.length) {
    groups.push({
      label: t("docTemplates.variables.groups.custom"),
      variables: fields.map((f) => f.key),
    });
  }
  return groups;
}

export function blockVariableGroups(t: T): VariableGroup[] {
  return [{ label: t("docTemplates.variables.groups.company"), variables: BLOCK_VARIABLES }];
}
