import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/terminos")({
  head: () => humaHead("Términos y condiciones", "Condiciones de uso de la plataforma HUMA."),
  component: Terms,
});

function Terms() {
  return (
    <LegalPage
      title="Términos y condiciones"
      intro="Estas condiciones regulan el uso de HUMA por parte de las empresas que contratan el servicio y de las personas que lo usan en su nombre. Al usar la plataforma, las aceptás."
    >
      <section>
        <h2>1. El servicio</h2>
        <p>
          HUMA es una plataforma en la nube para gestionar procesos de Recursos Humanos: nómina,
          legajos, onboarding, offboarding, documentos, calendarios, encuestas, plantillas y
          reportes. Podemos sumar, mejorar o cambiar funciones para mejorar el servicio.
        </p>
      </section>
      <section>
        <h2>2. Cuentas y accesos</h2>
        <ul>
          <li>
            La empresa define quiénes tienen acceso y con qué permisos, dentro de los límites de su
            plan.
          </li>
          <li>Cada persona es responsable de cuidar su contraseña y de no compartir su acceso.</li>
          <li>
            La empresa es responsable de que la información que carga sea correcta y de contar con
            el consentimiento o la base legal para cargar datos de sus colaboradores.
          </li>
        </ul>
      </section>
      <section>
        <h2>3. Planes, precios y facturación</h2>
        <ul>
          <li>
            Los planes (Esencial, Pro y HUMA+) se cobran por colaborador activo, con un mínimo
            mensual por plan. Se debitan por mes, el mismo día del alta de la empresa, con el medio
            de pago registrado; también se pueden pagar por año (equivale a 10 meses).
          </li>
          <li>
            Esencial y Pro tienen un setup inicial de USD 250 por única vez, bonificado con pago
            anual. En HUMA+ está incluido.
          </li>
          <li>Para más de 200 colaboradores existe el plan Empresas, con precio por volumen.</li>
          <li>
            Si se sube de plan, el cambio es inmediato y se cobra la diferencia proporcional a los
            días que quedan del mes.
          </li>
          <li>
            Si se baja de plan, el cambio se aplica en el próximo débito; el mes en curso no se
            reintegra.
          </li>
          <li>
            Los precios están expresados en dólares estadounidenses; el equivalente en moneda local
            es aproximado y depende de la cotización del día.
          </li>
        </ul>
      </section>
      <section>
        <h2>4. Uso aceptable</h2>
        <p>
          No está permitido usar HUMA para fines ilegales, cargar información que no corresponda,
          intentar acceder a datos de otras empresas, ni afectar el funcionamiento de la plataforma.
        </p>
      </section>
      <section>
        <h2>5. Propiedad de la información</h2>
        <p>
          La información que carga la empresa le pertenece. HUMA solo la usa para prestar el
          servicio, como se explica en la Política de privacidad. La marca, el software y los
          contenidos de HUMA son de HUMA.
        </p>
      </section>
      <section>
        <h2>6. Baja del servicio</h2>
        <p>
          La empresa puede dar de baja el servicio cuando quiera; el acceso se mantiene hasta el
          final del mes ya pagado. Antes de la baja puede exportar su información.
        </p>
      </section>
      <section>
        <h2>7. Responsabilidad</h2>
        <p>
          Trabajamos para que HUMA esté disponible y funcione bien, pero no podemos garantizar que
          el servicio no tenga interrupciones. HUMA no reemplaza el asesoramiento legal, contable ni
          laboral de la empresa.
        </p>
      </section>
      <section>
        <h2>8. Contacto y ley aplicable</h2>
        <p>
          Estas condiciones se rigen por las leyes de la República Argentina. Para cualquier
          consulta, escribinos a {LEGAL_CONTACT}.
        </p>
      </section>
    </LegalPage>
  );
}
