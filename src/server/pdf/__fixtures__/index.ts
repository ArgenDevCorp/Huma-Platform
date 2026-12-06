/**
 * Engine fixtures described in docs/B16-DESIGN.md ("Resultados de la PoC"): a one-page
 * certificate, a three-page contract with lists and a table, and a ten-page document.
 */

export const CERTIFICATE = `<h1 data-align="center">Constancia de trabajo</h1>
<p data-align="justify">Por medio de la presente, <strong>{{razon_social}}</strong> (CUIT {{cuit_empresa}}) deja constancia de que <strong>{{nombre_completo}}</strong>, legajo {{legajo}}, presta servicios en la empresa desde el {{fecha_ingreso}}, con el puesto de <em>{{puesto}}</em> en el área {{area}}, bajo la modalidad {{modalidad}} y jornada {{jornada}}.</p>
<p>Se extiende la presente a pedido de la persona interesada, para ser presentada ante quien corresponda, el {{fecha_hoy}}.</p>
<p></p>
<p data-align="right">{{razon_social}}</p>`;

const clause = (n: number) =>
  `<h2>Cláusula ${n}</h2><p data-align="justify">Las partes acuerdan que la presente cláusula regula las obligaciones de cada una durante la vigencia de la relación laboral, con <u>subrayado</u>, <s>tachado</s> y <a href="https://example.com">un link</a>. El texto sigue lo suficiente para ocupar varias líneas y probar el ajuste de línea y el justificado de párrafos largos con palabras de distinto ancho.</p>`;

export const CONTRACT = `<h1 data-align="center">Contrato de trabajo por tiempo indeterminado</h1>
<p>Entre <strong>{{razon_social}}</strong> y <strong>{{nombre_completo}}</strong> se celebra el presente contrato.</p>
${[1, 2, 3, 4].map(clause).join("")}
<ol><li><p>Primera obligación</p><ul><li><p>Detalle anidado</p></li><li><p>Otro detalle</p></li></ul></li><li><p>Segunda obligación</p></li><li><p>Tercera obligación</p></li></ol>
<blockquote><p>Una cita con sangría y barra lateral.</p></blockquote>
<table><tbody><tr><th><p>Concepto</p></th><th><p>Detalle</p></th><th><p>Monto</p></th></tr>
${Array.from({ length: 18 }, (_, i) => `<tr><td><p>Concepto ${i + 1}</p></td><td><p>Descripción del concepto número ${i + 1}</p></td><td><p>{{campo_remuneracion}}</p></td></tr>`).join("")}
<tr><td colspan="2"><p>Total</p></td><td><p>—</p></td></tr></tbody></table>
<hr>
${[5, 6, 7].map(clause).join("")}
<p>Firmas:</p>`;

export const LONG_DOCUMENT = Array.from(
  { length: 10 },
  (_, page) =>
    `<h2>Sección ${page + 1}</h2>${Array.from({ length: 6 }, () => clause(page + 1)).join("")}<hr data-page-break>`,
).join("");

export const SAMPLE_VALUES: Record<string, string> = {
  razon_social: "Ejemplo S.A.",
  cuit_empresa: "30-12345678-9",
  nombre_completo: "Ana Pérez",
  legajo: "42",
  fecha_ingreso: "1 de marzo de 2020",
  puesto: "Analista",
  area: "Finanzas",
  modalidad: "Híbrida",
  jornada: "Completa",
  fecha_hoy: "5 de diciembre de 2026",
  campo_remuneracion: "$ 1.000.000,00",
};
