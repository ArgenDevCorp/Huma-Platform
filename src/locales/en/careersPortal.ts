import type spanish from "../es/careersPortal";

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** Public careers portal, P1 (search and filters, branding, "Done", help) and its settings. */
export default {
  filters: {
    label: "Search and filter jobs",
    search: "Search",
    searchPlaceholder: "Role, area or city",
    area: "Area",
    location: "Location",
    mode: "Work mode",
    any: "All",
    option: "{label} ({count})",
    clear: "Clear filters",
    open: "Filters",
    openCount: "Filters ({count})",
    apply_one: "Show 1 job",
    apply_other: "Show {count} jobs",
    close: "Close",
    results_one: "1 job",
    results_other: "{count} jobs",
    noResultsTitle: "No jobs match these filters",
    noResultsBody: "Try another search or clear the filters.",
  },
  tabs: {
    label: "Portal sections",
    jobs: "Jobs",
    about: "About us",
  },
  about: {
    title: "About {company}",
    website: "Website",
    linkedin: "LinkedIn",
    newTab: "(opens in a new tab)",
    responseTime: "Response time",
  },
  responseTime: {
    days_one: "We usually reply within 1 day",
    days_other: "We usually reply within about {count} days",
    weeks_one: "We usually reply within 1 week",
    weeks_other: "We usually reply within about {count} weeks",
  },
  done: {
    nextTitle: "What happens now",
    nextReview: "The {company} team reviews your application.",
    nextContact: "If your profile moves forward, they will write to the email you left.",
    nextNoReply: "If it does not, you may not get another message.",
    dataTitle: "Your data",
    dataBodyEmail: "To see or delete your data, write to {company} at {email}.",
    dataBody: "To see or delete your data, write to {company}.",
    otherJobs: "See other jobs at {company}",
    theCompany: "the company",
  },
  help: {
    title: "Help with your application",
    howTitle: "How to apply",
    howBody:
      "Pick a job, fill in the form and confirm your email with the link we send you. Until you confirm, the application is not sent.",
    afterTitle: "What happens next",
    afterBody: "The {company} team reviews applications and gets in touch by email.",
    dataTitle: "Your data",
    dataBodyEmail: "To see or delete your data, write to {company} at {email}.",
    dataBody: "To see or delete your data, write to {company}.",
    // DRAFT_LEGAL: pending legal review (B10).
    platform:
      "HUMA is the platform {company} uses to publish its openings. HUMA does not make hiring decisions: {company} does.",
    privacy: "Privacy",
  },
  settings: {
    title: "Portal appearance",
    description:
      "How your careers portal looks. Text and one image only: the portal takes no HTML or custom styles.",
    cover: "Cover image",
    coverHint:
      "PNG, JPG or WEBP, up to 512 KB. Shown at the top of the portal, cropped to the width. The image is public exactly as uploaded, embedded data included (for example, a phone photo's location): use one without personal data.",
    coverUpload: "Upload cover",
    coverReplace: "Change cover",
    coverRemove: "Remove cover",
    coverAlt: "Cover preview",
    coverSaved: "Cover updated.",
    coverRemoved: "Cover removed.",
    coverError: "We could not upload the image. Use a PNG, JPG or WEBP up to 512 KB.",
    accent: "Accent color",
    accentHint:
      "Used on the portal's buttons and links. It needs good contrast (AA) with a light background and white text.",
    accentReset: "Use the HUMA color",
    accentContrast: "Contrast: {ratio}:1",
    accentFails:
      "This color does not have enough contrast (at least 4.5:1). To save, pick a darker one or choose “Use the HUMA color”.",
    welcome: "Welcome line",
    welcomeHint: "Shown under the portal title. Up to {max} characters.",
    about: "About us",
    aboutHint:
      "Plain text, up to {max} characters. Shown on the side on computers and in a tab on phones.",
    website: "Website",
    linkedin: "LinkedIn page",
    urlHint: "https links only.",
    invalidWebsite: "Enter a valid https address, for example https://yourcompany.com.",
    invalidLinkedin: "Enter a linkedin.com address starting with https://.",
    responseDays: "Usual response time (days)",
    responseDaysHint:
      "Optional. Shown on the posting and after confirming: “We usually reply within about 2 weeks”. 1 to {max} days.",
    invalidResponseDays: "Enter a number from 1 to {max}.",
    count: "{count}/{max}",
    decimal: ".",
    sitemap: "Sitemap",
    sitemapHint:
      "It only lists your published postings. Search engines reach your postings from the portal; Google Search Console asks to verify the domain, so there is no need to submit it for now.",
    portalOff: "Turn on the careers portal for these details to show.",
    saveError: "We could not save. Check the highlighted fields.",
    contactHint:
      "The portal help shows your reply-to address ({email}) for data requests. Change it in Settings → Company.",
    contactMissing:
      "Without a reply-to address, the portal help asks candidates to write to the company without showing one. Add it in Settings → Company.",
  },
  draft: {
    saved: "Draft saved on this device.",
    restored: "We restored the draft you saved on this device.",
    discard: "Delete draft",
    discarded: "Draft deleted.",
  },
} satisfies Shape<typeof spanish>;
