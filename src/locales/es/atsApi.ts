/** Settings → Selección → API (ATS public API v1). */
export default {
  title: "API de Selección",
  description:
    "Conectá otro sistema (un portal de empleos, tu ATS o tu herramienta de datos) para leer vacantes y postulaciones, cargar postulaciones y moverlas de etapa.",
  loadError: "No se pudo cargar la configuración de la API.",
  mfaRequired:
    "Para habilitar la API o crear credenciales necesitás verificación en dos pasos. Activala en Mi cuenta, cerrá sesión y volvé a entrar con tu código. Apagarla y revocar credenciales funciona sin ella.",
  goToAccount: "Ir a Mi cuenta",
  enabled: "API habilitada",
  enabledHint:
    "Apagada, ninguna credencial funciona. Al prenderla vuelven a funcionar las que no estén revocadas ni vencidas.",
  confirmOnTitle: "¿Habilitar la API de Selección?",
  confirmOnBody:
    "Los sistemas con una credencial van a poder hacer lo que permitan sus permisos, incluso leer datos de candidatos. Creá credenciales solo para sistemas de confianza y revocalas cuando dejen de usarse.",
  confirmOn: "Habilitar",
  cancel: "Cancelar",
  credentials: "Credenciales",
  credentialsHint:
    "Cada credencial tiene sus permisos y un vencimiento. Hasta 10 activas por empresa.",
  empty: "Todavía no hay credenciales.",
  create: "Crear credencial",
  createDisabled: "Habilitá la API para crear credenciales.",
  columns: {
    name: "Nombre",
    scopes: "Permisos",
    created: "Creada",
    expires: "Vence",
    lastUsed: "Último uso",
    status: "Estado",
    actions: "Acciones",
  },
  createdBy: "por {name}",
  creatorInactive:
    "Quien la creó ya no es propietario ni administrador. La credencial sigue funcionando: revisá si todavía hace falta.",
  notDeployed:
    "La API no está disponible en este entorno, pero estas credenciales siguen sin revocar. Podés revocarlas desde acá.",
  never: "Nunca",
  status: {
    active: "Activa",
    expired: "Vencida",
    revoked: "Revocada",
  },
  scopes: {
    jobs_read: "Ver vacantes",
    applications_read: "Ver postulaciones",
    applications_write: "Cargar, mover y rechazar postulaciones",
    candidates_read: "Ver datos de candidatos",
  },
  scopeHints: {
    jobs_read: "Vacantes con sus etapas.",
    applications_read: "Etapa, estado y fuente, sin nombre ni correo de la persona.",
    applications_write:
      "Postulaciones desde otros sistemas, cambios de etapa y rechazos con motivo.",
    candidates_read:
      "Nombre y correo de las personas. Con “Ver postulaciones”, también sus postulaciones. Los CV no se pueden descargar por la API.",
  },
  revoke: "Revocar",
  revokeTitle: "¿Revocar la credencial {name}?",
  revokeBody:
    "El sistema que la usa deja de tener acceso en el momento. No se puede deshacer: si lo necesitás de nuevo, creá otra credencial.",
  revoked: "Credencial revocada.",
  form: {
    title: "Nueva credencial",
    description: "Elegí solo los permisos que el sistema necesita.",
    name: "Nombre",
    nameHint: "Para reconocerla después. Por ejemplo: Portal de empleos.",
    scopes: "Permisos",
    expiry: "Vence en",
    days: "{days} días",
    submit: "Crear credencial",
    creating: "Creando…",
  },
  token: {
    title: "Copiá la credencial ahora",
    body: "Es la única vez que la vas a ver. Guardala en un gestor de secretos y no la compartas por correo ni chat. Si la perdés, revocala y creá otra.",
    label: "Credencial",
    copy: "Copiar",
    copied: "Credencial copiada.",
    copyError: "No se pudo copiar. Seleccioná el texto y copialo a mano.",
    expires: "Vence el {date}.",
    done: "Ya la guardé",
  },
  docs: "Cómo usarla: enviá la credencial en el encabezado Authorization: Bearer <credencial>.",
  errors: {
    mfa_required: "Necesitás verificación en dos pasos para hacer este cambio.",
    pilot_disabled: "Selección está apagada para la empresa.",
    api_disabled: "Habilitá la API antes de crear credenciales.",
    credential_limit: "Llegaste a 10 credenciales activas. Revocá alguna para crear otra.",
    not_found: "La credencial ya no existe.",
    failed: "No se pudo completar el cambio. Volvé a intentar.",
  },
  saved: "Cambio guardado.",
};
