import { createFileRoute } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { LEGAL_CONTACT, LegalPage } from "@/components/legal-page";

export const Route = createFileRoute("/seguridad")({
  head: () =>
    humaHead("Seguridad", "Cómo protege HUMA la información de las empresas y sus equipos."),
  component: Security,
});

function Security() {
  return (
    <LegalPage
      title="Seguridad"
      intro="La información de un equipo de trabajo es sensible. Estas son las prácticas con las que la protegemos."
    >
      <section>
        <h2>Acceso por permisos</h2>
        <ul>
          <li>Cada empresa define quién puede ver o editar cada módulo, persona por persona.</li>
          <li>El equipo de HUMA accede solo con un usuario identificado y para dar soporte.</li>
          <li>Los resultados de encuestas no se muestran para grupos de menos de 5 respuestas.</li>
        </ul>
      </section>
      <section>
        <h2>Datos protegidos</h2>
        <ul>
          <li>Toda la comunicación con la plataforma viaja cifrada (HTTPS).</li>
          <li>La información de cada empresa está separada de la de las demás.</li>
          <li>
            Hacemos copias de seguridad periódicas para poder recuperar la información ante un
            incidente.
          </li>
        </ul>
      </section>
      <section>
        <h2>Buenas prácticas para tu equipo</h2>
        <ul>
          <li>Usá contraseñas largas y únicas, y no las compartas.</li>
          <li>
            Revisá cada tanto quién tiene acceso en Administración y quitá los accesos que ya no
            hagan falta.
          </li>
          <li>Cerrá sesión en computadoras compartidas.</li>
        </ul>
      </section>
      <section>
        <h2>Si ves algo raro</h2>
        <p>
          Si detectás un acceso que no reconocés o una posible vulnerabilidad, escribinos a{" "}
          {LEGAL_CONTACT}. Lo revisamos con prioridad y te contamos qué hicimos.
        </p>
      </section>
    </LegalPage>
  );
}
