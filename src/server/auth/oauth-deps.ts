/**
 * Wiring of the OAuth callback hooks. Part B has none (MFA step only); part C (SSO policy)
 * plugs `sso_record_login`, the `sso` access step and the tenant check of decision 30 here.
 */
import type { CallbackDeps } from "./oauth";

export function defaultCallbackDeps(): CallbackDeps {
  return {};
}
