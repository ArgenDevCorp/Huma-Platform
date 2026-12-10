/** Settings → Selección → API (ATS public API v1). */
export default {
  title: "Recruiting API",
  description:
    "Connect another system (a job board, your ATS or your data tool) to read jobs and applications, add applications and move them between stages.",
  loadError: "Could not load the API settings.",
  mfaRequired:
    "Enabling the API or creating credentials requires two-step verification. Turn it on in My account, sign out and sign in again with your code. Turning the API off and revoking credentials work without it.",
  goToAccount: "Go to My account",
  enabled: "API enabled",
  enabledHint:
    "While off, no credential works. Turning it on restores the ones that are not revoked or expired.",
  confirmOnTitle: "Enable the Recruiting API?",
  confirmOnBody:
    "Systems with a credential will be able to do what its permissions allow, including reading candidate data. Create credentials only for trusted systems and revoke them when no longer used.",
  confirmOn: "Enable",
  cancel: "Cancel",
  credentials: "Credentials",
  credentialsHint:
    "Each credential has its own permissions and expiry. Up to 10 active per company.",
  empty: "No credentials yet.",
  create: "Create credential",
  createDisabled: "Enable the API to create credentials.",
  columns: {
    name: "Name",
    scopes: "Permissions",
    created: "Created",
    expires: "Expires",
    lastUsed: "Last used",
    status: "Status",
    actions: "Actions",
  },
  createdBy: "by {name}",
  creatorInactive:
    "Its creator is no longer an owner or admin. The credential still works: check whether it is still needed.",
  notDeployed:
    "The API is not available in this environment, but these credentials are not revoked. You can revoke them here.",
  never: "Never",
  status: {
    active: "Active",
    expired: "Expired",
    revoked: "Revoked",
  },
  scopes: {
    jobs_read: "View jobs",
    applications_read: "View applications",
    applications_write: "Add, move and reject applications",
    candidates_read: "View candidate data",
  },
  scopeHints: {
    jobs_read: "Jobs with their stages.",
    applications_read: "Stage, status and source, without the person's name or email.",
    applications_write:
      "Applications from other systems, stage changes and rejections with a reason.",
    candidates_read:
      "Names and emails. With “View applications”, also their applications. CVs cannot be downloaded through the API.",
  },
  revoke: "Revoke",
  revokeTitle: "Revoke the credential {name}?",
  revokeBody:
    "The system using it loses access immediately. This cannot be undone: create another credential if you need it again.",
  revoked: "Credential revoked.",
  form: {
    title: "New credential",
    description: "Pick only the permissions the system needs.",
    name: "Name",
    nameHint: "To recognize it later. For example: Job board.",
    scopes: "Permissions",
    expiry: "Expires in",
    days: "{days} days",
    submit: "Create credential",
    creating: "Creating…",
  },
  token: {
    title: "Copy the credential now",
    body: "This is the only time you will see it. Keep it in a secrets manager and do not share it by email or chat. If you lose it, revoke it and create another.",
    label: "Credential",
    copy: "Copy",
    copied: "Credential copied.",
    copyError: "Could not copy. Select the text and copy it manually.",
    expires: "Expires on {date}.",
    done: "I saved it",
  },
  docs: "How to use it: send the credential in the Authorization: Bearer <credential> header.",
  errors: {
    mfa_required: "This change requires two-step verification.",
    pilot_disabled: "Recruiting is off for the company.",
    api_disabled: "Enable the API before creating credentials.",
    credential_limit: "You reached 10 active credentials. Revoke one to create another.",
    not_found: "The credential no longer exists.",
    failed: "The change could not be completed. Try again.",
  },
  saved: "Change saved.",
};
