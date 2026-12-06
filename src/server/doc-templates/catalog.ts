/**
 * HUMA document models (decision 8), adopted on first use like the mail catalog.
 * DRAFT_LEGAL: pendiente de revisión legal (B16). Every text below is an orientative draft; the
 * screens show "Modelo orientativo: revisalo con tu abogado".
 */
import {
  DEFAULT_PAGE_SETTINGS,
  type CustomField,
  type DocTemplateCatalogEntry,
} from "@/lib/doc-templates/types";

const p = (text: string, align: "justify" | "left" | "center" | "right" = "justify") =>
  align === "left" ? `<p>${text}</p>` : `<p data-align="${align}">${text}</p>`;
const h1 = (text: string) => `<h1 data-align="center">${text}</h1>`;
const h2 = (text: string) => `<h2>${text}</h2>`;
const v = (key: string) => `<span data-variable="${key}">{{${key}}}</span>`;
const sign = (es: boolean) =>
  `<p></p><p></p>${p(es ? "Firma de la persona trabajadora: ____________________" : "Employee signature: ____________________", "left")}${p(
    es
      ? `Por ${v("razon_social")}: ____________________`
      : `For ${v("razon_social")}: ____________________`,
    "left",
  )}`;

const field = (
  key: string,
  label: string,
  type: CustomField["type"],
  required = true,
  currency?: string,
) => ({ key, label, type, required, ...(currency ? { currency } : {}) }) satisfies CustomField;

// DRAFT_LEGAL: pendiente de revisión legal (B16)
export const DOC_TEMPLATE_CATALOG: readonly DocTemplateCatalogEntry[] = [
  {
    key: "huma.constancia_trabajo",
    category: "employment",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [],
    locales: {
      es: {
        name: "Constancia de trabajo",
        description: "Certifica que la persona trabaja en la empresa, con ingreso y puesto.",
        title: "Constancia de trabajo – {{nombre}} {{apellido}}",
        body:
          h1("Constancia de trabajo") +
          p(
            `Por medio de la presente, ${v("razon_social")} (CUIT ${v("cuit_empresa")}) deja constancia de que ${v("nombre_completo")}, legajo ${v("legajo")}, presta servicios en la empresa desde el ${v("fecha_ingreso")}, con el puesto de ${v("puesto")} en el área ${v("area")}, bajo la modalidad ${v("modalidad")} y con jornada ${v("jornada")}.`,
          ) +
          p(
            `Se extiende la presente a pedido de la persona interesada, para ser presentada ante quien corresponda, el ${v("fecha_hoy")}.`,
          ) +
          `<p></p>` +
          p(v("razon_social"), "right"),
      },
      en: {
        name: "Employment certificate",
        description: "Certifies that the person works at the company, with start date and role.",
        title: "Employment certificate – {{nombre}} {{apellido}}",
        body:
          h1("Employment certificate") +
          p(
            `${v("razon_social")} (tax id ${v("cuit_empresa")}) hereby certifies that ${v("nombre_completo")}, employee number ${v("legajo")}, has worked at the company since ${v("fecha_ingreso")} as ${v("puesto")} in ${v("area")}, with a ${v("modalidad")} work arrangement and a ${v("jornada")} schedule.`,
          ) +
          p(`Issued at the request of the employee on ${v("fecha_hoy")}.`) +
          `<p></p>` +
          p(v("razon_social"), "right"),
      },
    },
  },
  {
    key: "huma.acuerdo_teletrabajo",
    category: "employment",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [
      field("campo_dias_remotos", "Días de trabajo remoto por semana", "number"),
      field("campo_compensacion_gastos", "Compensación de gastos", "money", false, "ARS"),
    ],
    locales: {
      es: {
        name: "Acuerdo de teletrabajo",
        description: "Acuerdo de trabajo remoto según la Ley 27.555 (modelo).",
        title: "Acuerdo de teletrabajo – {{nombre}} {{apellido}}",
        body:
          h1("Acuerdo de teletrabajo") +
          p(
            `Entre ${v("razon_social")} (CUIT ${v("cuit_empresa")}), en adelante “la empresa”, y ${v("nombre_completo")}, legajo ${v("legajo")}, en adelante “la persona trabajadora”, se celebra el presente acuerdo de teletrabajo en los términos de la Ley 27.555.`,
          ) +
          h2("1. Modalidad") +
          p(
            `La persona trabajadora prestará tareas en forma remota ${v("campo_dias_remotos")} días por semana. El cambio a la modalidad remota es voluntario y reversible.`,
          ) +
          h2("2. Jornada y desconexión") +
          p(
            "La jornada pactada se respeta en la modalidad remota. La persona trabajadora tiene derecho a no ser contactada fuera de su jornada.",
          ) +
          h2("3. Elementos de trabajo y gastos") +
          p(
            `La empresa proveerá el equipamiento necesario y compensará los gastos de conectividad y servicios con ${v("campo_compensacion_gastos")} por mes.`,
          ) +
          h2("4. Protección de datos") +
          p(
            "La persona trabajadora resguardará la información de la empresa según sus políticas internas.",
          ) +
          p(`Lugar y fecha: ${v("fecha_hoy")}.`, "left") +
          sign(true),
      },
      en: {
        name: "Remote work agreement",
        description: "Remote work agreement (Argentine Law 27,555, model).",
        title: "Remote work agreement – {{nombre}} {{apellido}}",
        body:
          h1("Remote work agreement") +
          p(
            `This remote work agreement is entered into between ${v("razon_social")} (tax id ${v("cuit_empresa")}), “the company”, and ${v("nombre_completo")}, employee number ${v("legajo")}, “the employee”, under Law 27,555.`,
          ) +
          h2("1. Arrangement") +
          p(
            `The employee will work remotely ${v("campo_dias_remotos")} days per week. The change is voluntary and reversible.`,
          ) +
          h2("2. Working hours and right to disconnect") +
          p(
            "Agreed working hours apply to remote work. The employee may not be contacted outside them.",
          ) +
          h2("3. Equipment and expenses") +
          p(
            `The company provides the necessary equipment and pays ${v("campo_compensacion_gastos")} per month for connectivity and utilities.`,
          ) +
          h2("4. Data protection") +
          p("The employee will protect company information according to internal policies.") +
          p(`Date: ${v("fecha_hoy")}.`, "left") +
          sign(false),
      },
    },
  },
  {
    key: "huma.acuerdo_confidencialidad",
    category: "employment",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [],
    locales: {
      es: {
        name: "Acuerdo de confidencialidad",
        description: "Compromiso de confidencialidad sobre la información de la empresa.",
        title: "Acuerdo de confidencialidad – {{nombre}} {{apellido}}",
        body:
          h1("Acuerdo de confidencialidad") +
          p(
            `${v("nombre_completo")}, legajo ${v("legajo")}, se compromete frente a ${v("razon_social")} a mantener la confidencialidad de toda información a la que acceda con motivo de su trabajo.`,
          ) +
          `<ol><li><p>No divulgar información de clientes, proveedores, precios, procesos ni datos personales.</p></li><li><p>Usar la información solo para sus tareas.</p></li><li><p>Devolver o destruir la información al terminar la relación laboral.</p></li></ol>` +
          p(
            "La obligación de confidencialidad subsiste después de terminada la relación laboral.",
          ) +
          p(`Fecha: ${v("fecha_hoy")}.`, "left") +
          sign(true),
      },
      en: {
        name: "Confidentiality agreement",
        description: "Commitment to keep company information confidential.",
        title: "Confidentiality agreement – {{nombre}} {{apellido}}",
        body:
          h1("Confidentiality agreement") +
          p(
            `${v("nombre_completo")}, employee number ${v("legajo")}, agrees with ${v("razon_social")} to keep confidential any information accessed because of their work.`,
          ) +
          `<ol><li><p>Not to disclose information about customers, suppliers, prices, processes or personal data.</p></li><li><p>To use the information only for their duties.</p></li><li><p>To return or destroy the information when the employment ends.</p></li></ol>` +
          p("The confidentiality obligation survives the end of the employment.") +
          p(`Date: ${v("fecha_hoy")}.`, "left") +
          sign(false),
      },
    },
  },
  {
    key: "huma.entrega_equipamiento",
    category: "employment",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [
      field("campo_equipamiento", "Equipamiento entregado", "long_text"),
      field("campo_fecha_entrega", "Fecha de entrega", "date"),
    ],
    locales: {
      es: {
        name: "Constancia de entrega de equipamiento",
        description: "Registro del equipamiento entregado a la persona.",
        title: "Entrega de equipamiento – {{nombre}} {{apellido}}",
        body:
          h1("Constancia de entrega de equipamiento") +
          p(
            `${v("nombre_completo")}, legajo ${v("legajo")}, recibe de ${v("razon_social")} el ${v("campo_fecha_entrega")} el siguiente equipamiento de trabajo:`,
          ) +
          `<blockquote><p>${v("campo_equipamiento")}</p></blockquote>` +
          p(
            "Se compromete a usarlo para sus tareas, cuidarlo y devolverlo cuando la empresa lo pida o al terminar la relación laboral.",
          ) +
          sign(true),
      },
      en: {
        name: "Equipment handover receipt",
        description: "Record of the equipment handed over to the person.",
        title: "Equipment handover – {{nombre}} {{apellido}}",
        body:
          h1("Equipment handover receipt") +
          p(
            `${v("nombre_completo")}, employee number ${v("legajo")}, receives from ${v("razon_social")} on ${v("campo_fecha_entrega")} the following work equipment:`,
          ) +
          `<blockquote><p>${v("campo_equipamiento")}</p></blockquote>` +
          p(
            "The employee agrees to use it for work, take care of it and return it when requested or when the employment ends.",
          ) +
          sign(false),
      },
    },
  },
  {
    key: "huma.notificacion_politica",
    category: "other",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [field("campo_politica", "Nombre de la política", "text")],
    locales: {
      es: {
        name: "Notificación de política interna",
        description: "La persona toma conocimiento de una política de la empresa.",
        title: "Notificación de política – {{nombre}} {{apellido}}",
        body:
          h1("Notificación de política interna") +
          p(
            `${v("nombre_completo")}, legajo ${v("legajo")}, declara haber recibido y leído la política “${v("campo_politica")}” de ${v("razon_social")}, y se compromete a cumplirla.`,
          ) +
          p(`Fecha: ${v("fecha_hoy")}.`, "left"),
      },
      en: {
        name: "Internal policy notice",
        description: "The person acknowledges a company policy.",
        title: "Policy notice – {{nombre}} {{apellido}}",
        body:
          h1("Internal policy notice") +
          p(
            `${v("nombre_completo")}, employee number ${v("legajo")}, confirms having received and read the “${v("campo_politica")}” policy of ${v("razon_social")}, and agrees to comply with it.`,
          ) +
          p(`Date: ${v("fecha_hoy")}.`, "left"),
      },
    },
  },
  {
    key: "huma.certificado_capacitacion",
    category: "training",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [
      field("campo_curso", "Nombre de la capacitación", "text"),
      field("campo_horas", "Horas", "number"),
      field("campo_fecha_fin", "Fecha de finalización", "date"),
    ],
    locales: {
      es: {
        name: "Certificado de capacitación",
        description: "Certifica que la persona completó una capacitación.",
        title: "Certificado de capacitación – {{nombre}} {{apellido}}",
        body:
          h1("Certificado de capacitación") +
          p(
            `${v("razon_social")} certifica que ${v("nombre_completo")} completó la capacitación “${v("campo_curso")}”, de ${v("campo_horas")} horas, finalizada el ${v("campo_fecha_fin")}.`,
            "center",
          ) +
          `<p></p>` +
          p(v("fecha_hoy"), "right"),
      },
      en: {
        name: "Training certificate",
        description: "Certifies that the person completed a training.",
        title: "Training certificate – {{nombre}} {{apellido}}",
        body:
          h1("Training certificate") +
          p(
            `${v("razon_social")} certifies that ${v("nombre_completo")} completed the “${v("campo_curso")}” training, ${v("campo_horas")} hours long, finished on ${v("campo_fecha_fin")}.`,
            "center",
          ) +
          `<p></p>` +
          p(v("fecha_hoy"), "right"),
      },
    },
  },
  {
    key: "huma.contrato_indeterminado",
    category: "employment",
    settings: DEFAULT_PAGE_SETTINGS,
    customFields: [
      field("campo_remuneracion", "Remuneración bruta mensual", "money", true, "ARS"),
      field("campo_convenio", "Convenio colectivo y categoría", "text", false),
    ],
    locales: {
      es: {
        name: "Contrato por tiempo indeterminado (modelo)",
        description: "Modelo de contrato de trabajo por tiempo indeterminado.",
        title: "Contrato de trabajo – {{nombre}} {{apellido}}",
        body:
          h1("Contrato de trabajo por tiempo indeterminado") +
          p(
            `Entre ${v("razon_social")} (CUIT ${v("cuit_empresa")}), en adelante “el empleador”, y ${v("nombre_completo")}, ${v("tipo_documento")} ${v("numero_documento")}, CUIL ${v("cuil")}, en adelante “la persona trabajadora”, se celebra el presente contrato de trabajo.`,
          ) +
          h2("1. Objeto y puesto") +
          p(
            `La persona trabajadora se desempeñará como ${v("puesto")} en el área ${v("area")}, desde el ${v("fecha_ingreso")}.`,
          ) +
          h2("2. Jornada y modalidad") +
          p(
            `Jornada ${v("jornada")}, modalidad ${v("modalidad")}. Convenio aplicable: ${v("campo_convenio")}.`,
          ) +
          h2("3. Remuneración") +
          p(`Remuneración bruta mensual: ${v("campo_remuneracion")}.`) +
          h2("4. Período de prueba") +
          p("El contrato se rige por el período de prueba que establece la legislación vigente.") +
          h2("5. Legislación aplicable") +
          p(
            "Para todo lo no previsto rige la Ley de Contrato de Trabajo y el convenio colectivo aplicable.",
          ) +
          p(`Fecha: ${v("fecha_hoy")}.`, "left") +
          sign(true),
      },
      en: {
        name: "Permanent employment contract (model)",
        description: "Model permanent employment contract.",
        title: "Employment contract – {{nombre}} {{apellido}}",
        body:
          h1("Permanent employment contract") +
          p(
            `This employment contract is entered into between ${v("razon_social")} (tax id ${v("cuit_empresa")}), “the employer”, and ${v("nombre_completo")}, ${v("tipo_documento")} ${v("numero_documento")}, CUIL ${v("cuil")}, “the employee”.`,
          ) +
          h2("1. Role") +
          p(
            `The employee will work as ${v("puesto")} in ${v("area")}, starting on ${v("fecha_ingreso")}.`,
          ) +
          h2("2. Schedule and arrangement") +
          p(
            `${v("jornada")} schedule, ${v("modalidad")} arrangement. Collective agreement: ${v("campo_convenio")}.`,
          ) +
          h2("3. Pay") +
          p(`Gross monthly pay: ${v("campo_remuneracion")}.`) +
          h2("4. Probation period") +
          p("The probation period set by current law applies.") +
          h2("5. Governing law") +
          p(
            "Anything not covered here is governed by the Employment Contract Law and the applicable collective agreement.",
          ) +
          p(`Date: ${v("fecha_hoy")}.`, "left") +
          sign(false),
      },
    },
  },
];

export function catalogEntry(key: string): DocTemplateCatalogEntry | undefined {
  return DOC_TEMPLATE_CATALOG.find((e) => e.key === key);
}
