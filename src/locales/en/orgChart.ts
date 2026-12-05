export default {
  meta: {
    title: "Org chart",
    description: "The company structure built from each person's manager.",
  },
  pageTitle: "Org chart",
  subtitle: "Who reports to whom. Click a person to open their record.",
  loading: "Loading org chart…",
  error: "We couldn't load the org chart. Please try again shortly.",
  empty: "There are no active people yet. Once you load your payroll, the org chart shows up here.",
  search: {
    placeholder: "Search by name or position",
    label: "Search person",
    noResults: "No results",
  },
  area: {
    label: "Focus by area",
    all: "All areas",
  },
  controls: {
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Fit",
    expandAll: "Expand all",
    collapseAll: "Collapse",
    help: "Wheel or +/− to zoom, drag or use the arrow keys to move, 0 to fit.",
  },
  node: {
    reports_one: "{count} direct report",
    reports_other: "{count} direct reports",
    expand: "Show {name}'s team",
    collapse: "Hide {name}'s team",
    open: "Open {name}'s record",
    noPosition: "No position",
  },
  warnings: {
    orphans_one: "{count} person has a manager who is not active: shown at the top.",
    orphans_other: "{count} people have a manager who is not active: shown at the top.",
    cycles: "We found a circular manager chain and cut it so it can be drawn.",
  },
  canvasLabel: "Company org chart",
};
