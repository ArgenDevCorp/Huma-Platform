export default {
  meta: {
    title: "Organigrama",
    description: "La estructura de la empresa armada con el jefe de cada persona.",
  },
  pageTitle: "Organigrama",
  subtitle: "Quién reporta a quién. Hacé click en una persona para abrir su legajo.",
  loading: "Cargando organigrama…",
  error: "No pudimos cargar el organigrama. Probá de nuevo en un rato.",
  empty: "Todavía no hay personas activas. Cuando cargues la nómina, el organigrama aparece acá.",
  search: {
    placeholder: "Buscar por nombre o puesto",
    label: "Buscar persona",
    noResults: "Sin resultados",
  },
  area: {
    label: "Enfocar por área",
    all: "Todas las áreas",
  },
  controls: {
    zoomIn: "Acercar",
    zoomOut: "Alejar",
    fit: "Encajar",
    expandAll: "Expandir todo",
    collapseAll: "Colapsar",
    help: "Rueda o +/− para zoom, arrastrá o usá las flechas para moverte, 0 para encajar.",
  },
  node: {
    reports_one: "{count} reporte directo",
    reports_other: "{count} reportes directos",
    expand: "Mostrar equipo de {name}",
    collapse: "Ocultar equipo de {name}",
    open: "Abrir legajo de {name}",
    noPosition: "Sin puesto",
  },
  warnings: {
    orphans_one: "{count} persona tiene un jefe que no está activo: la mostramos arriba de todo.",
    orphans_other:
      "{count} personas tienen un jefe que no está activo: las mostramos arriba de todo.",
    cycles: "Encontramos una cadena de jefes circular; la cortamos para poder dibujarla.",
  },
  canvasLabel: "Organigrama de la empresa",
};
