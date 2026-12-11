export default {
  continueWithGoogle: "Continuar con Google",
  continueWithMicrosoft: "Continuar con Microsoft",
  redirecting: "Redirigiendo…",
  or: "o",
  namesRequired: "Completá tu nombre y apellido antes de continuar.",
  inAppTitle: "Abrí este link en Chrome o Safari para continuar con {provider}.",
  inAppBody:
    "Google y Microsoft no permiten ingresar desde el navegador de esta app. Copiá el link y abrilo en tu navegador.",
  copyLink: "Copiar link",
  copied: "Link copiado",
  existingAccountHint: "Si entrás con Google o Microsoft, usá ese botón.",
  errors: {
    sso_failed: "No pudimos completar el ingreso con tu cuenta. Probá de nuevo.",
    sso_no_account:
      "No hay una cuenta de HUMA para esa cuenta. Pedile una invitación a tu empresa.",
    email_mismatch:
      "Entraste con una cuenta de otro mail. Usá la cuenta del mail de la invitación.",
    email_unverified: "Tu proveedor no confirmó ese mail. Usá otra forma de ingreso.",
    personal_account:
      "Las cuentas personales de Microsoft no están habilitadas. Usá tu cuenta de trabajo.",
    no_access: "Tu cuenta no tiene acceso a ninguna empresa.",
    invalid_invitation: "La invitación no es válida o ya fue usada.",
    already_member: "Ya sos miembro de esta empresa.",
    sso_tenant_mismatch:
      "Tu empresa exige ingresar con su cuenta corporativa. Usá la cuenta de tu empresa.",
    method_disabled: "Ese método de ingreso no está habilitado.",
    not_allowed: "No tenés permiso para esta acción.",
    rate_limited: "Demasiados intentos. Esperá unos minutos.",
    captcha_required: "Demasiados intentos. Esperá unos minutos.",
    captcha_invalid: "Demasiados intentos. Esperá unos minutos.",
    failed: "No pudimos completar el ingreso con tu cuenta. Probá de nuevo.",
  },
  identities: {
    sectionTitle: "Formas de ingreso vinculadas",
    sectionDescription: "Las cuentas con las que podés entrar a HUMA.",
    email: "Mail y contraseña",
    google: "Google",
    microsoft: "Microsoft",
    other: "Otro proveedor",
    linkedAt: "Vinculada el {date}",
    lastUsed: "Último ingreso: {date}",
    noticeTitle: "Desactivamos la contraseña y las passkeys anteriores",
    noticeBody:
      "Vinculaste una cuenta nueva desde la pantalla de ingreso. Por seguridad, la contraseña y las passkeys que tenías dejaron de funcionar. Si querés volver a usar contraseña, creala ahora.",
    createPassword: "Crear contraseña",
    createPasswordSent: "Te mandamos un mail para crear la contraseña.",
  },
  policy: {
    stepTitle: "Tu empresa exige ingresar con su cuenta corporativa",
    stepSubtitle: "Para seguir, ingresá con la cuenta de trabajo de tu empresa.",
    stepNoProvider:
      "Tu empresa exige ingreso corporativo pero no hay un proveedor disponible. Escribile a quien administra HUMA en tu empresa.",
    graceBanner:
      "Desde el {date} vas a tener que ingresar con la cuenta corporativa de tu empresa.",
    sectionTitle: "Ingreso corporativo (SSO)",
    sectionDescription:
      "Exigí que el equipo entre con la cuenta de Google Workspace o Microsoft de la empresa. Vos, como propietario, siempre podés entrar con tus métodos actuales.",
    ownerOnly: "Solo el propietario de la empresa puede cambiar esta configuración.",
    google: "Google Workspace",
    microsoft: "Microsoft Entra ID",
    googleDomains: "Dominios (separados por coma)",
    googleDomainsHint: "Ejemplo: miempresa.com",
    microsoftDomain: "Dominio verificado en Microsoft",
    microsoftResolve: "Buscar tenant",
    microsoftTenant: "ID del tenant",
    microsoftResolveFailed: "No encontramos un tenant de Microsoft para ese dominio.",
    save: "Guardar",
    saved: "Conexión guardada. Probala ingresando con tu cuenta corporativa.",
    test: "Probar ingreso",
    disable: "Desactivar",
    disabled: "Conexión desactivada.",
    status: {
      pending: "Pendiente de prueba",
      active: "Activa",
      disabled: "Desactivada",
      none: "Sin configurar",
    },
    pendingHint:
      "La conexión se activa la primera vez que un propietario o administrador entra con ella.",
    enforceTitle: "Exigir ingreso corporativo",
    enforceDescription:
      "Requiere tener al menos una conexión activa y la verificación en dos pasos obligatoria para propietarios y administradores.",
    enforceOn: "Exigir con 7 días de aviso",
    enforceNow: "Exigir ahora",
    enforceOff: "Dejar de exigir",
    enforcedFrom: "Se exige desde el {date}.",
    sessionHours: "Pedir de nuevo el ingreso corporativo cada (horas)",
    enforcementSaved: "Configuración guardada.",
    readinessTitle: "Estado del equipo",
    readinessName: "Persona",
    readinessDomain: "Dominio",
    readinessLinked: "Vinculada",
    readinessLast: "Último ingreso corporativo",
    readinessReset: "Desvincular",
    readinessResetDone: "Vinculación borrada. La próxima vez que entre se vuelve a vincular.",
    yes: "Sí",
    no: "No",
    never: "Nunca",
    inviteWarning:
      "Tu empresa exige ingreso corporativo: la persona invitada va a tener que entrar con la cuenta de la empresa.",
    acceptOnly:
      "Esta empresa exige ingresar con la cuenta corporativa. Aceptá la invitación con ese botón.",
    mfaLocked:
      "No podés dejar de exigir la verificación en dos pasos mientras la empresa exige ingreso corporativo.",
    errors: {
      sso_enforced_locked:
        "No se pueden cambiar los datos de la conexión mientras se exige el ingreso corporativo.",
      invalid_domains: "Revisá los dominios: tienen que ser como miempresa.com.",
      invalid_tenant: "El ID del tenant no es válido.",
      last_active_connection:
        "Es la última conexión activa: primero dejá de exigir el ingreso corporativo.",
      no_active_connection: "Necesitás al menos una conexión activa (probada) para exigirlo.",
      mfa_enforcement_required:
        "Primero exigí la verificación en dos pasos a propietarios y administradores.",
      forbidden:
        "No tenés permiso para esta acción. Puede que tengas que ingresar con la verificación en dos pasos.",
      failed: "No pudimos guardar el cambio. Probá de nuevo.",
    },
  },
};
