# Plan de ejecución detallado (de B3 al lanzamiento)

Fecha: 2026-12-05. Actualizado el 2026-12-10 con el estado real de `origin/develop` y
`origin/main` (último merge a `main`: #136). Reemplaza las secciones 5 a 7 de
`docs/ANALISIS-Y-PLAN.md`, que describen el proyecto antes de tener backend y quedan como
referencia histórica.

## Dónde estamos

Los números son pull requests mergeados en GitHub. "Verificar" quiere decir que el código no
alcanza para confirmarlo y hay que mirarlo en el ambiente real.

| Bloque                               | Estado                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entornos y dominios                  | Staging en `dev.humateams.com` (Worker `huma-web-staging`, deploy automático a cada merge a `main`, con migraciones). Producción en `humateams.com` y `www.humateams.com` (Worker `huma-web`, solo manual). Ya no se usa `sekai.com.ar` (#90, #93). `develop` y `main` estaban al día entre sí hasta #135 (el release #136).                                                                   |
| B0. Pipeline propio y CI             | Hecho (#1, #2). CI con formato, typecheck, lint, tests, build, pgTAP, lint de esquema y gitleaks. Dependabot mensual hacia `develop`, sin majors (#124 a #126), con las actualizaciones de dependencias y de Actions ya aplicadas (#110 a #116).                                                                                                                                               |
| B1 a B3. Auth, personas, archivos    | Hechos (#6, #7, #9, #10). El smoke test de B3 pasó en local el 2026-12-10; falta en staging (`CIERRES-2026-12-10.md`).                                                                                                                                                                                                                                                                         |
| B11 (T1 a T8), B9, B4, B5, B10 A a C | Hechos y en `main` (#12 a #22; de B11 queda la prueba de humo con Playwright, T10, y la T9 se verifica): stack privado y guardas, administración y permisos por módulo, mail con cola y cron, encuestas, headers, límites, Turnstile, MFA, cifrado, `/healthz`, antivirus (adaptador, apagado), copia de Storage y runbooks. Lo que falta es configuración tuya (ver `PENDIENTES-USUARIO.md`). |
| B6. Firma                            | Hecho en su versión propia (#39): firma electrónica de la empresa para la conformidad, sin certificador externo (decisión B6). Falta la revisión legal de los textos.                                                                                                                                                                                                                          |
| B7. Cobros                           | No empezado: no hay código de Mercado Pago ni de facturación en `src/server`.                                                                                                                                                                                                                                                                                                                  |
| B8. Integraciones                    | Parcial: Calendario de empresa en la base (#43), Inicio y Analytics en el servidor (#43, #44). No hay feed ICS, revocación de accesos ni Humi con IA.                                                                                                                                                                                                                                          |
| B10 D. Lanzamiento                   | Pendiente: textos legales (esperan al abogado), salida de Cloudflare Access, pentest y primer cliente. Decisión de antivirus: sin ClamAV hasta el primer cliente; después, un Cloudflare Container que duerme solo (unos USD 6 por mes; estimación en `PENDIENTES-USUARIO.md`, B10 C3).                                                                                                        |
| Extras en `main`                     | Modo prueba de mails por empresa, con la empresa HUMA Test (`organizations.email_sandbox`, #64, endurecido en #107); editar colaboradores y mail corporativo (#41); Calendario e Inicio en la base (#43); Analytics en el servidor (#44); CUIL con dígito verificador (#96); correcciones de QA (#52 a #58).                                                                                   |
| B13. Gestión de personas             | Hecho (#46 a #50): organigrama, responsable de onboarding, alertas a líderes y vacaciones y licencias.                                                                                                                                                                                                                                                                                         |
| B14 a B22. Mejoras grandes           | Implementados y en `main` (#61 a #89, integrados con #75 y #89), con una ronda fuerte de revisión de seguridad (#98 a #109, incluido #108: se rechazan los hashes de enlace plantados en `/sign` y `/k`). Quedan sus smoke tests en staging y lo marcado como tuyo en `PENDIENTES-USUARIO.md`.                                                                                                 |
| B21. Passkeys y SSO                  | En `main` (#74, #84 a #88, seguridad en #105). Faltan T1b y T15 con tus pasos U1 a U5 y SAML (T11, T12), que espera a un cliente.                                                                                                                                                                                                                                                              |
| B12. Selección (ATS), piloto         | En `main` (#128, #130, #132, #135; documentación en #133, [`modules/ats.md`](../modules/ats.md)). Apagado por empresa: lo prende un administrador de plataforma de HUMA en `/dashboard/platform` (exige MFA). Portal de empleos y postulación pública detrás de dos flags por empresa; la subida de CV queda cerrada sin antivirus.                                                            |
| B12. API v1 y PDA                    | API v1 y credenciales en `develop` (#141), apagada (`RECRUITING_API_ENABLED` en `"false"` en `wrangler.jsonc`); antes de un cliente: pentest, bypass de Access para `/api/v1/*` y prender el flag. La PDA sigue en la rama `feat/b12-api-pda`, sin mergear; sus migraciones se renumeran al retomar.                                                                                           |

## Cómo usar este plan

1. Cada bloque tiene su archivo con: objetivo, estado actual, decisiones, modelo de datos,
   tareas para agentes, verificación y pendientes.
2. Para lanzar una tarea, el mensaje al agente es: "Leé `docs/plan/00-brief-agentes.md` y
   `docs/plan/<archivo del bloque>.md` completos, y hacé la tarea Tx". Así el agente tiene las
   reglas, las decisiones y el contrato del bloque, y no solo el texto de la tarea.
3. Respetá el esfuerzo sugerido. Las tareas de migraciones con RLS, flujos públicos, webhooks,
   cobros, cifrado y revisión de seguridad van con esfuerzo **alto**: no las bajes.
4. Las tareas marcadas "en paralelo" se pueden lanzar a la vez porque tienen archivos
   exclusivos. El resto va en orden.
5. Algunas tareas son de **contrato**: fijan los archivos y nombres exactos antes de
   construir, porque el código va a cambiar antes. Son B4 T0, B10 B1, y la primera tarea de
   B5, B6, B7, B8 (cada parte) y B12.
   - **Con archivos por tarea:** B9, B11, B4 (su T0 los confirma) y la parte A de B10.
   - **A nivel de decisiones, modelo de datos y tareas:** B5 a B8, B12 y las partes B a D de
     B10. Los archivos exclusivos los escribe su contrato o el coordinador al lanzarlas.

   Lo que nunca se probó en
   este repo (cron en Workers, nonces de CSP, Sentry con Nitro, antivirus, cambio de monto en
   Mercado Pago) entra como **prueba de concepto** con resultado sí/no antes de construir encima.

6. Los datos de proveedores (precios, APIs, límites) están con su link en
   **[`fuentes-externas.md`](./fuentes-externas.md)**. Lo que dice "verificar" hay que
   confirmarlo antes de usarlo. Los temas legales son decisiones tuyas con tu abogado o
   contador, no tareas para agentes.

## Bloques

| Bloque | Archivo                                                                  | Qué resuelve                                                                                                                                                                                                                                                                                                                                                                                                       | Depende de                                      |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| B3     | [`B3-cierre.md`](./B3-cierre.md)                                         | Hecho (#10). Queda el smoke test en staging y la lista de pendientes que pasan a otros bloques.                                                                                                                                                                                                                                                                                                                    | —                                               |
| B11    | [`B11-calidad.md`](./B11-calidad.md)                                     | **T1 a T8 hechos** (#12, #15); T9 verificar; **T10 (prueba de humo con Playwright) pendiente**, no está en el CI. Herramientas para agentes, test de seguridad de la base, deuda técnica, prueba de humo en el CI.                                                                                                                                                                                                 | Continuo                                        |
| B9     | [`B9-administracion.md`](./B9-administracion.md)                         | **Hecho** (#13). Pantalla real de permisos por módulo, áreas y sedes, datos e imagen de la empresa en la base.                                                                                                                                                                                                                                                                                                     | B3                                              |
| B4     | [`B4-mail.md`](./B4-mail.md)                                             | **Hecho** (#16). Mail con dominio propio, cola de envíos, cron, invitaciones y "olvidé mi contraseña" por mail, contacto.                                                                                                                                                                                                                                                                                          | B3 (B9 recomendado)                             |
| B10    | [`B10-seguridad-y-lanzamiento.md`](./B10-seguridad-y-lanzamiento.md)     | **A a C hechos** (#14, #17, #18, #19); **D pendiente** (producción, salida de Access, legales y pentest). MFA, cifrado, headers, límites, backups, antivirus, observabilidad, producción, salida de Access, legales. Hoja de ruta de compliance en #117.                                                                                                                                                           | B4 (A1, A2 y A5 en paralelo)                    |
| B5     | [`B5-encuestas.md`](./B5-encuestas.md)                                   | **Hecho** (#20). Encuestas reales con link personal, anonimato y resultados calculados en el servidor.                                                                                                                                                                                                                                                                                                             | B4                                              |
| B6     | [`B6-firma.md`](./B6-firma.md)                                           | **Hecho en su versión propia** (#39, sin certificador). Firma electrónica con proveedor y webhook verificado (sustituidos por la firma propia).                                                                                                                                                                                                                                                                    | B3, B4, decisión legal                          |
| B7     | [`B7-cobros.md`](./B7-cobros.md)                                         | **No empezado.** Planes aplicados en el servidor, cobro recurrente con Mercado Pago, factura de ARCA.                                                                                                                                                                                                                                                                                                              | B9, decisiones fiscales                         |
| B8     | [`B8-integraciones.md`](./B8-integraciones.md)                           | **Parcial** (Calendario en la base, #43). Calendario en la base, feed ICS, revocación de accesos, Humi con IA (los feriados pasaron a B17).                                                                                                                                                                                                                                                                        | B4, B9 (C: B10)                                 |
| B12    | [`B12-ats.md`](./B12-ats.md)                                             | Módulo de reclutamiento. **Piloto en `main`** (#128, #130, #132, #135), apagado por empresa y prendido por administradores de plataforma de HUMA (MFA obligatorio): vacantes, postulaciones, entrevistas, portal y formulario público, motivos de rechazo, retención y pedidos de datos. API v1 en develop (#141, apagada); la PDA, en otra rama. Documentación del módulo: [`modules/ats.md`](../modules/ats.md). | B4, B9, B10 (B8)                                |
| B13    | [`B13-personas.md`](./B13-personas.md)                                   | **Hecho** (#46 a #50). Organigrama, buddy de onboarding, alertas al líder por mail y ausencias con saldo de vacaciones.                                                                                                                                                                                                                                                                                            | B3, B4, B9, B8 (parte A)                        |
| B14    | [`B14-autoservicio-ausencias.md`](./B14-autoservicio-ausencias.md)       | Portal del colaborador (cuenta sin membresía) y pedidos de vacaciones y licencias con aprobación del líder desde la app o por mail, delegación, escalación y cola de RRHH. **Implementado** (#68, #78) y con revisión de seguridad hecha (#98; ver `B14-DESIGN.md`).                                                                                                                                               | B13 D, B4; B17 recomendado; uso real con B10 D  |
| B15    | [`B15-recibos-firma-masiva.md`](./B15-recibos-firma-masiva.md)           | **Implementado** detrás de `PAYSLIPS_ENABLED` (#71, #81) y con revisión de seguridad (#99). Recibos de sueldo: subir el PDF o ZIP del período, separar y asignar por CUIL, revisar y mandar a conformidad masiva por B6, con panel y recordatorios.                                                                                                                                                                | B6, B10 B y C, B16 (antes), decisión legal      |
| B16    | [`B16-documentos-pdf-firma.md`](./B16-documentos-pdf-firma.md)           | **Implementado** (#70, #80) y con revisión de seguridad (#100). Plantillas de documentos con PDF generado en el servidor (membrete, versiones, variables, lote) que van al legajo o a la firma de B6; mejoras de plantillas de mail.                                                                                                                                                                               | B6, B10 B, editor de #59                        |
| B17    | [`B17-feriados-convenios.md`](./B17-feriados-convenios.md)               | Feriados nacionales y provinciales por sede, días no laborables de empresa, convenios con escala y reglas, y saldo de vacaciones por período. **Implementado** (#67, #77; la T5b entró con B14 parte B) y con revisión de seguridad (#101).                                                                                                                                                                        | B13 D, B9, B11 T1 a T3                          |
| B18    | [`B18-cobertura-equipo.md`](./B18-cobertura-equipo.md)                   | **Implementado** (#69, #79) y con revisión de seguridad (#102). Mapa de calor de cobertura por área, mínimos por área, fechas clave que avisan o bloquean, y aviso al cargar o aprobar una ausencia.                                                                                                                                                                                                               | B13 D; B17 y B14 (costuras)                     |
| B19    | [`B19-legajo-timeline.md`](./B19-legajo-timeline.md)                     | **Implementado** (#72, #82) y con revisión de seguridad (#103). Historia laboral con fecha efectiva, línea de tiempo del legajo y vista "así estaba el día X"; sueldo cifrado opcional.                                                                                                                                                                                                                            | B22; B10 B (sueldo)                             |
| B20    | [`B20-pulsos-onboarding-buddy.md`](./B20-pulsos-onboarding-buddy.md)     | **Implementado** (#73, #83) y con revisión de seguridad (#104); falta lo legal. Pulsos identificados de los días 7, 30 y 90, señal de atención temprana, panel de salud del onboarding y buddy sugerido.                                                                                                                                                                                                           | B5, B13 B a D; B17 recomendado; decisión legal  |
| B21    | [`B21-passkeys-sso.md`](./B21-passkeys-sso.md)                           | **Implementado** (#74, #84 a #88) y con revisión de seguridad (#105); faltan tus pasos U1 a U5 y SAML. Passkeys, ingreso con Google y Microsoft, SSO obligatorio por empresa; SAML diseñado para v2.                                                                                                                                                                                                               | B10 A3 y A4; tus pasos U1 a U4; B14 recomendado |
| B22    | [`B22-unificacion-legajo-nomina.md`](./B22-unificacion-legajo-nomina.md) | **Implementado** (#65, #66, #76) y con revisión de seguridad (#106). Una sola pantalla "Personas" (lista y ficha con pestañas por permiso) en lugar de Nómina y Legajos; recorta lo que el servidor manda de más.                                                                                                                                                                                                  | B13                                             |

## Orden recomendado

Estado al 2026-12-10 en cada punto. "Hecho" quiere decir mergeado en `main` (tabla de arriba).

1. **Smoke test de B3 en staging** (`B3-cierre.md`, T6, pasos 2 y 3): es lo único que queda
   de B3. Estado: pasó en local el 2026-12-10; los pasos para staging están en
   [`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), junto con las revisiones de seguridad
   completadas de B18, B19 y B20, la T4 de B11 y los smoke tests locales de B16, B18, B20 y B22.
2. **B11, tareas T1 a T3** (stack privado para agentes, guarda del bootstrap, test de
   seguridad de la base y pgTAP sin base vacía): son chicas y hacen más seguro todo lo que
   sigue. Estado: hecho (#12, #15). Del resto de B11 (punto 10) falta la T10.
3. **B9 Administración:** sin la pantalla de permisos, cada miembro nuevo que no sea admin
   necesita que alguien edite la base a mano. Además, el nombre y el logo de la empresa se
   necesitan en los mails (B4) y en las facturas (B7). Estado: hecho (#13).
4. **B4 Mail**, y en paralelo **B10 A1, A2 y A5** (CSP, headers, cadena de suministro). Los
   límites y el MFA (A3 y A4) arrancan cuando B4 T3 y T7 estén en `main`. B4 se mergea por
   partes (ver su archivo). Estado: hecho (#14, #16, #17). La CSP sigue en modo solo reporte
   (`CSP_ENFORCE = false` en `src/security-headers.ts`).
5. **B10 partes B y C** (cifrado **antes** de tener datos reales, backups, antivirus,
   observabilidad), y después la **parte D** (producción, legales, salida de Access).
   Estado: B y C hechos (#18, #19); D pendiente. El antivirus queda sin activar hasta el
   primer cliente.
6. **Primer cliente piloto** posible acá: B3 + B9 + B4 + B10. El cobro puede ser manual
   (factura de ARCA hecha a mano) hasta B7. Estado: el código ya está; faltan la parte D de
   B10 y tus pasos de configuración.
7. **B5 Encuestas**, **B6 Firma**, **B7 Cobros** y **B8 Integraciones**, en ese orden o según
   lo que pidan los pilotos. Estado: B5 hecho (#20), B6 hecho en su versión propia (#39), B7
   sin empezar, B8 parcial (Calendario en la base, #43).
8. **B12 ATS** cuando el núcleo esté estable. Su portal público espera a B10 y a un pentest.
   Estado: piloto en `main` (#128, #130, #132, #135), apagado por empresa; API v1 en `develop`
   (#141), apagada; PDA en `feat/b12-api-pda`; el portal público y la API no se abren a clientes
   hasta el pentest.
9. **B13 Gestión de personas** (organigrama, buddy, alertas al líder, ausencias): después de
   B4, B9 y la parte A de B8; se puede adelantar a B12 si lo piden los pilotos. Estado: hecho
   (#46 a #50).
10. El resto de **B11** se intercala cuando haya lugar (T4 antes de abrir a clientes).
    Estado: T4 a T8 hechos en #15; T9 verificar; T10 (prueba de humo con Playwright) pendiente.

### Mejoras grandes (B14 a B22), después de B13

Orden por dependencias y valor. Cada bloque arranca con su T0, que confirma el estado de los
anteriores; si el coordinador cambia el orden, rigen los "si X ya está en `main`" de cada plan y
la regla de "Migraciones entre bloques" de abajo.

11. **B22 Personas (unificación de Legajos y Nómina):** es la base de montaje de la ficha por
    pestañas que usan B14, B15, B16, B17, B19 y B20, no depende de ningún bloque nuevo y su PR 1
    cierra lecturas de más (datos personales y de baja) en el servidor. Ir primero evita que
    seis bloques monten en `dashboard.records.tsx` y después haya que moverlos.
    Estado: T0 a T11 hechos (#65, #66 y #76) con los valores por defecto; la revisión de
    seguridad (T11) dejó dos arreglos chicos y los riesgos residuales de las decisiones 12 y 13
    ([`B22-DESIGN.md`](../B22-DESIGN.md), sección 8). Ya está en `main`, con revisión de seguridad en #106; el smoke test en staging (T12): verificar. Las pestañas y acciones de B15, B16, B17 y B20 se montan cuando esos bloques traigan
    sus componentes ([`B22-DESIGN.md`](../B22-DESIGN.md), secciones 6 y 7).
12. **B17 Feriados y convenios:** no necesita mails ni cron, y es lo que cuentan los días hábiles
    de B14 (escalación, saldo), B18 (días libres) y B20 (envío de pulsos). Con B17 en `main`,
    esos bloques lo usan directo en vez de dejar costuras para después. Estado: hecho (#67, #77),
    con revisión de seguridad (#101).
13. **B14 Autoservicio de ausencias:** lo más pedido por un piloto. Su parte A (portal del
    colaborador) es la base de "Mis recibos", "Mis documentos" y de los pulsos logueados.
    Con B17 ya mergeado, escribe la migración `20270104002000_b14_holidays_balance.sql` y usa
    el saldo por período. Para empleados reales espera a B10 D (salida de Access). Estado: hecho
    (#68, #78) con revisión de seguridad (#98).
14. **B18 Cobertura del equipo:** con B14 y B17 en `main`, su T6 (pantalla de aprobación) y su
    T7 (feriados) corren dentro del bloque. Estado: hecho (#69, #79), con revisión
    de seguridad (T9, #102). Falta el smoke test en staging (verificar).
15. **B16 Plantillas de documentos con PDF:** mejora el día a día de RRHH sin bloqueo legal
    para la generación y suma las mejoras de mail. Va antes que B15 porque B15 está frenado por
    la respuesta legal, Resend Pro y las muestras reales; los dos alimentan B6 y comparten el
    modelo de lote (dueño: B15). Estado: T0 a T13 implementados y con revisión de seguridad
    (T12) hecha ([`B16-DESIGN.md`](../B16-DESIGN.md)); en `main` (#70, #80) y revisión de
    seguridad en #100. Falta el smoke test en staging con la medición de CPU (verificar).
16. **B15 Recibos con firma masiva:** se construye con `PAYSLIPS_ENABLED` apagado en producción
    hasta que tu abogado confirme que la conformidad electrónica alcanza. Crea
    `document_batches` y agrupa ahí también los envíos de B16. Estado: implementado (#71, #81)
    con revisión de seguridad (#99); sigue apagado en producción (`PAYSLIPS_ENABLED`).
17. **B19 Legajo 360 con línea de tiempo:** necesita B22 y, con este orden, encuentra en `main`
    todas sus fuentes (B14, B15, B16, B17) y las suma en una sola T6. La parte B (sueldos)
    espera tu decisión. Se puede adelantar justo después de B22 si lo piden los pilotos: en ese
    caso cada bloque posterior suma su fuente. Estado: T0 a T8 y T10 implementados con los
    valores por defecto (sueldos cifrados, `payroll:edit`) y fuentes de B20 y B14 parte B
    sumadas y revisadas (PR #82); la revisión de seguridad se hizo en #103 ([`B19-DESIGN.md`](../B19-DESIGN.md)).
18. **B20 Pulsos de onboarding y buddy:** usa los días libres de B17 y suma sus fuentes a la
    línea de tiempo de B19. Los pulsos identificados esperan la aprobación de tu abogado; la
    parte D (ranking de buddy) se puede adelantar sola. Estado: partes 1 y 2 en `main` (#73, #83) con
    revisión de seguridad (#104), con los valores por defecto; quedan T11 en staging, T12 y lo
    legal ([`B20-DESIGN.md`](../B20-DESIGN.md)).
19. **B21 Passkeys y SSO:** depende de tus pasos U1 a U4 (apps de Google y Microsoft, cuentas de
    prueba) y del dominio definitivo. Va después de B14 para hacer una sola vez los cruces del
    portal (`finishSignIn`, `accept_portal`, `sso_satisfied`). La parte A (passkeys) se puede
    adelantar en cualquier momento, pero nunca en paralelo con la T2 de B14 (las dos tocan
    `src/server/auth/actions.ts`). Estado: en `main` (#74, #84 a #88) con revisión de seguridad
    (#105); faltan T1b y T15 con tus pasos U1 a U5, y SAML (T11, T12) espera a un cliente.

### Migraciones entre bloques (regla común de B14 a B22)

Cada bloque tiene un rango de timestamps por número, no por orden de merge: B14 `20270101…`,
B15 `20270102…`, B16 `20270103…`, B17 `20270104…`, B18 `20270105…`, B19 `20270106…`, B20
`20270107…`, B21 `20270108…` y B22 `20270109…`. La única migración fuera de su rango es
`20270104002000_b14_holidays_balance.sql`, que escribe el segundo de B14 y B17.

- **El problema:** el CI arma la base con `db reset`, que aplica **todas** las migraciones por
  timestamp; staging y producción aplican con `db push --include-all`, que aplica las pendientes
  en orden de merge. Si dos bloques redefinen el mismo objeto y se mergean en orden distinto al
  de sus timestamps, las bases divergen sin que falle un test local.
- **La regla:** el bloque que se mergea segundo y redefine un objeto que otro ya redefinió pone
  su versión (completa, partiendo de la vigente) en una migración con timestamp **posterior** a
  todas las de `main` que lo tocan. Si su rango no alcanza, el coordinador le asigna uno. La T0
  de cada bloque hace el `grep` de definiciones.
- **Con el orden recomendado**, los únicos objetos compartidos son estos, y quedan resueltos así:

| Objeto                                                                              | Lo redefinen               | Cómo queda con el orden recomendado                                                      |
| ----------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------- |
| `upsert_absence_type`, `private.add_business_days`, `vacation_balance_inputs`       | B14 y B17                  | B14 (segundo) escribe `20270104002000_b14_holidays_balance.sql` con la versión combinada |
| checks `email_outbox_link_table_check` y `email_outbox_link_purpose_check`          | B14 y B20                  | B20 (timestamp posterior) copia los valores de B14                                       |
| `private.can_view_people`                                                           | B15 y B21                  | B21 (timestamp posterior) parte de la de B15 y conserva `payslips`                       |
| `has_role`, `can_access`, `shares_org`, `set_mfa_enforcement`                       | B21                        | —                                                                                        |
| `email_render_context`                                                              | B14                        | — (B15, B16 y B20 no la tocan)                                                           |
| `email_daily_cap`, `email_run_automations`, RPCs de B6, `authorize_file_download`   | B15 (después, B7 el tope)  | —                                                                                        |
| `update_employee`, `delete_retired_org_key`                                         | B19                        | —                                                                                        |
| `assign_onboarding_buddy`, `save_employee_checklist`, `private.leader_milestone_on` | B20                        | —                                                                                        |
| política `exit_details_select`                                                      | B22                        | — (B22 va primero con timestamp alto: no toca nada de los demás)                         |
| `private.current_employee`                                                          | B14 (la crea) y B21        | B21 (timestamp posterior) suma `private.sso_satisfied` partiendo de la de B14            |
| `submit_absence_request`, `update_absence_request`                                  | B14 (las crea) y B18 (T6a) | B18 (segundo) las redefine completas partiendo de la versión de B14 en `main`            |
| chequeo 6 de `00_security_lint` (RPCs autorizadas con `private.current_employee`)   | B14 (T1)                   | B18 no necesita excepción                                                                |

**Dueños únicos** (para no hacer dos veces lo mismo):

- modelo de lote de documentos (`document_batches` + `documents.batch_id`): **B15**;
- integración de la cobertura con el portal y la aprobación (`coverage_for_request`, inserciones
  en las pantallas de B14): **T6 de B18**;
- generalizar la campana de avisos (`src/lib/files/types.ts`, `mapping.ts`,
  `notifications-popover.tsx`): **B14** (T8); B15 y B20 solo suman sus kinds;
- feriados: **B17** (B8 parte A ya no los tiene).

**Archivos que el coordinador serializa** (los tocan varios bloques): `src/lib/person/tabs.ts` y
`src/components/person/person-actions.tsx` (de B22), `src/routes/dashboard.settings.tsx`,
`scripts/org-lifecycle.ts` (cada tabla nueva se clasifica), `src/server/email/queue.ts`
(`renderContext`: B14, B16 y B20), `src/server/auth/actions.ts` (B14 y B21),
`src/server/cron/jobs.ts`, `src/security-headers.ts` (`TOKEN_PATH`: `/r` de B14 y `/p` de B20)
y `src/routeTree.gen.ts`.

## Decisiones que tenés que tomar (y para cuándo)

Cada bloque las detalla; este es el resumen.

| Decisión                                                                                                                                                                                                                                                                                                           | Para          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| Mover tus credenciales de staging fuera del repo y usar `--env-file` (después de B11 T1; no renombrarlo a `.dev.vars.staging`, que wrangler carga solo)                                                                                                                                                            | B11 T1        |
| Proveedor de mail: **recomendado Resend** (webhooks firmados, idempotencia, gratis hasta 3.000/mes)                                                                                                                                                                                                                | B4            |
| Dominio de marca: **resuelto**, `humateams.com` (#90, #93). Falta confirmar el dominio de envío de mail                                                                                                                                                                                                            | B4            |
| Casillas propias para soporte, ventas, legales y seguridad (reemplazan `opsbyhuma@gmail.com`)                                                                                                                                                                                                                      | B4 / B10      |
| Workers Paid en Cloudflare (cron con más CPU, Logpush)                                                                                                                                                                                                                                                             | B4            |
| Supabase Pro + PITR de 7 días en producción (desde USD 25 + unos USD 100 por mes)                                                                                                                                                                                                                                  | B10           |
| Clave maestra del cifrado: secret del Worker (recomendado para el piloto) o KMS externo                                                                                                                                                                                                                            | B10           |
| Sentry sí o no; servicio de monitoreo externo                                                                                                                                                                                                                                                                      | B10           |
| Textos legales, DPA, subencargados, transferencias internacionales y AAIP, con tu abogado                                                                                                                                                                                                                          | B10           |
| Pentest externo: cuándo y con quién                                                                                                                                                                                                                                                                                | B10 / B12     |
| **Decidido:** antivirus. Sin ClamAV hasta el primer cliente; después, un Cloudflare Container que duerme solo (unos USD 6 por mes, ver `PENDIENTES-USUARIO.md`, B10 C3). Mientras tanto la subida anónima de CV del portal de empleos queda cerrada                                                                | B10 / B12     |
| Pentest antes de abrir el portal público de empleos (`/careers`) y la postulación pública a clientes                                                                                                                                                                                                               | B12           |
| Texto de anonimato de encuestas (con tu abogado) y la palabra "IA" en landing y precios                                                                                                                                                                                                                            | B5            |
| Tipos de firma por documento y recibos de sueldo firmados (con tu abogado); proveedor de firma                                                                                                                                                                                                                     | B6            |
| Quién factura, condición frente al IVA, moneda de cobro, qué es "empleado activo", mora (con tu contador)                                                                                                                                                                                                          | B7            |
| Revocación de accesos de Google y Microsoft (trámite de publisher verification de Microsoft)                                                                                                                                                                                                                       | B8            |
| IA en Humi y en el ATS: sí o no, modelo y arquitectura                                                                                                                                                                                                                                                             | B8 / B12      |
| Alcance del ATS (10 preguntas en su archivo)                                                                                                                                                                                                                                                                       | B12           |
| Supuestos del saldo de vacaciones (con tu contador) y texto sobre comprobantes médicos (con tu abogado)                                                                                                                                                                                                            | B13           |
| **Workers Paid** (10 ms de CPU en el plan gratis): casi seguro necesario para generar PDFs (B16), recibos (B15) y los cron de B14, B17 y B20                                                                                                                                                                       | B14 a B20     |
| **Resend Pro** (el gratis manda 100 mails por día para toda la plataforma): antes de invitar en masa al portal (B14), mandar recibos (B15) o lotes de firma (B16)                                                                                                                                                  | B14 a B16     |
| Vigencia de la **Ley 27.802** (aviso de vacaciones de 30 días, tramos de 7 días, certificado médico con diagnóstico; hubo una cautelar), con tu abogado                                                                                                                                                            | B14, B17, B18 |
| Pantalla única "Personas"; que el perfil Líder deje de recibir datos personales y que quien tiene solo Legajos no vea motivos de baja (migración T4); lo que cada perfil pasa a ver en pantalla; se pierde la búsqueda sin acentos                                                                                 | B22           |
| Modelo de vacaciones por período (1/10 a 30/4, vence el 31/5, arrastre automático de hasta 1/3 desde el 1/1), `ledger_start_year` 2026, plantillas de CCT "a revisar" y feriados provinciales (con tu contador); no guardar afiliación sindical                                                                    | B17           |
| Portal del colaborador sin membresía, aprobar desde el mail sin sesión, escalación a 3 días hábiles, cancelar vacaciones aprobadas, invitaciones solo a mails del legajo, borrar usuarios huérfanos a los 90 días; art. 154 y comprobantes médicos (con tu abogado)                                                | B14           |
| Ingresos futuros en el porcentaje de cobertura; fechas clave que bloquean el autoservicio (con tu abogado); qué ve el empleado                                                                                                                                                                                     | B18           |
| Fuente Unicode, variables sensibles (DNI, CUIL) en el cuerpo, quién firma por la empresa, textos modelo (con tu abogado) y los cambios del revisor (300 firmas por día, bloques solo con datos de empresa, sin vista previa HTML con datos reales, título solo con variables básicas, lote que vence a los 7 días) | B16           |
| ¿La conformidad electrónica alcanza para recibos? (bloquea ofrecerlos), texto de consentimiento, firma en disconformidad, carpeta Recibos con `payslips:view`, muestras reales para la P0                                                                                                                          | B15           |
| ¿HUMA guarda sueldos? (parte B), quién los ve, redactar los eventos de identidad viejos (irreversible), invitaciones a encuestas por persona en el legajo (cambia la postura de B5)                                                                                                                                | B19           |
| Pulsos identificados como excepción a "sin encuestas no anónimas" (con tu abogado), alerta al líder, convivencia con la encuesta anónima, retención de 24 meses, cifrar comentarios                                                                                                                                | B20           |
| Passkey o Google como segundo factor (por defecto no), dominio definitivo (RP ID de las passkeys), cuentas personales de Microsoft, publisher verification (compartido con B8), código por mail, reset de contraseña y passkeys al vincular Google o Microsoft (21 bis)                                            | B21           |
