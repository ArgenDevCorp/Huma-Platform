/** ATS strings read through t("ats.…"). The older ats* files are imported directly. */
export default {
  common: {
    loading: "Cargando…",
    unavailable: "No tenés acceso a este recurso o ya no existe.",
    retry: "Volver a intentar",
  },
  jobs: {
    operationConflict: "La vacante cambió mientras tanto. Revisá la lista y volvé a intentar.",
    operationError: "No se pudo cambiar el estado de la vacante. Volvé a intentar.",
  },
  posting: {
    title: "Aviso en el portal de empleos",
    loadError: "No se pudo cargar el aviso.",
    published: "Publicado",
    draft: "Borrador",
    openFirst: "Para publicarlo, abrí la vacante.",
    viewPublic: "Ver el aviso publicado",
    slug: "Identificador en la URL",
    slugHint: "Minúsculas, números y guiones. Ejemplo: analista-de-datos.",
    publicTitle: "Título público",
    publicDescription: "Descripción pública",
    conflict: "El aviso cambió. Cargá la última versión antes de volver a editarlo.",
    reload: "Cargar la última versión",
    slugTaken: "Ese identificador ya está en uso en la empresa. Elegí otro.",
    saveError: "No se pudo guardar el aviso. Revisá los datos.",
    unpublish: "Retirar el aviso",
    saveDraft: "Guardar como borrador",
    publish: "Publicar el aviso",
  },
  careers: {
    openings: "Vacantes abiertas",
    portal: "Portal de empleos",
    notFoundTitle: "No encontramos esta página",
    notFoundBody: "El aviso ya no está publicado o la dirección no es correcta.",
  },
};
