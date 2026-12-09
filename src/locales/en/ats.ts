/** ATS strings read through t("ats.…"). The older ats* files are imported directly. */
export default {
  common: {
    loading: "Loading…",
    unavailable: "You do not have access to this resource or it no longer exists.",
    retry: "Try again",
  },
  jobs: {
    operationConflict: "The vacancy changed in the meantime. Check the list and try again.",
    operationError: "The vacancy status could not be changed. Try again.",
  },
  posting: {
    title: "Careers portal posting",
    loadError: "The posting could not be loaded.",
    published: "Published",
    draft: "Draft",
    openFirst: "Open the vacancy to publish it.",
    viewPublic: "View the published posting",
    slug: "URL identifier",
    slugHint: "Lowercase letters, numbers and hyphens. Example: data-analyst.",
    publicTitle: "Public title",
    publicDescription: "Public description",
    conflict: "The posting changed. Load the latest version before editing it again.",
    reload: "Load the latest version",
    slugTaken: "That identifier is already in use in the company. Choose another one.",
    saveError: "The posting could not be saved. Check the data.",
    unpublish: "Unpublish",
    saveDraft: "Save as draft",
    publish: "Publish",
  },
  careers: {
    openings: "Open positions",
    portal: "Careers portal",
    notFoundTitle: "We could not find this page",
    notFoundBody: "The posting is no longer published or the address is wrong.",
  },
};
