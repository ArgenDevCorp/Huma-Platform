// Consent texts. Any change to `preboarding.text` must bump PREBOARDING_CONSENT_VERSION
// (src/lib/preboarding/consent.ts): the stored hash proves which text was accepted.
export default {
  preboarding: {
    text: "I authorize {orgName} to process the personal data and documents I provide in this form in order to manage my onboarding and my employment relationship. The data is stored in HUMA, the platform the company uses, and is not disclosed to third parties unless required by law. Filling in this form is voluntary; if I do not, the company will ask me for the data by other means. I may exercise my rights of access, rectification, update and deletion before the company (Argentine Law 25,326). The Agency for Access to Public Information, the supervisory authority under Law 25,326, handles complaints and claims about breaches of personal data protection rules.",
    checkbox: "I have read and accept the processing of my personal data",
  },
};
