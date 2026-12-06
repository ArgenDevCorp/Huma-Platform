import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { translate } from "@/lib/i18n";
import { DocTemplateEditor } from "@/components/doc-templates/doc-template-editor";

export const Route = createFileRoute("/dashboard/document-templates/$templateId")({
  head: () =>
    humaHead(translate("docTemplates.list.title"), translate("docTemplates.list.subtitle")),
  component: DocumentTemplatePage,
});

function DocumentTemplatePage() {
  const { templateId } = Route.useParams();
  return <DocTemplateEditor templateId={templateId} />;
}
