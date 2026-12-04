import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/privacidad")({
  head: () =>
    humaHead(
      "Política de privacidad",
      "Cómo HUMA trata los datos personales de las empresas y sus colaboradores.",
    ),
  component: Privacy,
});

function Privacy() {
  return (
    <LegalPage
      title="Política de privacidad"
      intro="En HUMA trabajamos con información de personas, y la cuidamos como tal. Acá contamos qué datos tratamos, para qué, cómo los protegemos y qué derechos tenés."
    >
      <section>
        <h2>1. Quiénes somos y qué rol cumplimos</h2>
        <p>
          HUMA es una plataforma de Recursos Humanos para pymes y startups. Cada empresa que
          contrata HUMA es la <b>responsable</b> de los datos de sus colaboradores; HUMA actúa como{" "}
          <b>encargada del tratamiento</b>: los guarda y procesa solo para prestar el servicio y
          según las instrucciones de esa empresa.
        </p>
      </section>
      <section>
        <h2>2. Qué datos tratamos</h2>
        <ul>
          <li>
            <b>De las personas usuarias de la empresa</b> (administradores y personas con permisos):
            nombre, mail corporativo, puesto y registros de uso.
          </li>
          <li>
            <b>De los colaboradores</b>, según lo que cargue la empresa: datos laborales (puesto,
            área, fecha de ingreso, modalidad), datos personales (documento, fecha de nacimiento,
            nacionalidad, contacto), contactos de emergencia y documentación del legajo.
          </li>
          <li>
            <b>Respuestas a encuestas</b>, que se muestran agrupadas y nunca por persona en grupos
            de menos de 5 respuestas.
          </li>
          <li>
            <b>De quienes nos contactan</b> desde la web: nombre, mail, empresa, país y la
            información del formulario.
          </li>
        </ul>
      </section>
      <section>
        <h2>3. Para qué los usamos</h2>
        <ul>
          <li>
            Prestar el servicio: legajos, onboarding, offboarding, documentos, encuestas y reportes.
          </li>
          <li>Dar soporte, avisar cambios importantes y facturar el plan contratado.</li>
          <li>Mejorar la plataforma con información agregada y anonimizada.</li>
        </ul>
        <p>No vendemos datos personales ni los usamos para publicidad de terceros.</p>
      </section>
      <section>
        <h2>4. Con quién los compartimos</h2>
        <p>
          Solo con proveedores que necesitamos para operar (por ejemplo, alojamiento en la nube y
          envío de mails), bajo acuerdos de confidencialidad, o cuando lo exija una autoridad
          competente. Si algún proveedor está fuera de Argentina, exigimos niveles de protección
          adecuados.
        </p>
      </section>
      <section>
        <h2>5. Cuánto tiempo los guardamos</h2>
        <p>
          Mientras la empresa mantenga su cuenta activa. Al finalizar el servicio, la empresa puede
          exportar su información; después la eliminamos dentro de los 90 días, salvo lo que debamos
          conservar por obligación legal.
        </p>
      </section>
      <section>
        <h2>6. Tus derechos</h2>
        <p>
          Según la Ley 25.326 de Protección de Datos Personales, podés pedir acceso, rectificación,
          actualización o supresión de tus datos. Si sos colaborador de una empresa cliente, te
          recomendamos hacerlo primero con tu empresa; también podés escribirnos a {LEGAL_CONTACT}.
        </p>
        <p>
          La Agencia de Acceso a la Información Pública, como órgano de control de la Ley 25.326,
          atiende denuncias y reclamos relacionados con el incumplimiento de las normas sobre
          protección de datos personales.
        </p>
      </section>
      <section>
        <h2>7. Cambios</h2>
        <p>
          Si cambiamos esta política, actualizamos la fecha de arriba y avisamos a las empresas
          clientes con anticipación cuando el cambio sea importante.
        </p>
      </section>
    </LegalPage>
  );
}
