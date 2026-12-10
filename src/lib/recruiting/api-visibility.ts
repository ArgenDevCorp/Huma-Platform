/**
 * Whether the Selección settings show the API block (and its "En esta página" link): the pilot
 * is on and the deployment serves /api/v1, or unrevoked credentials remain (left from a
 * rollback) so they can still be revoked. Staging and production do not serve it yet.
 */
export function recruitingApiVisible(
  data:
    | {
        pilotEnabled: boolean;
        deployed: boolean;
        credentials: ReadonlyArray<{ revokedAt: string | null }>;
      }
    | null
    | undefined,
): boolean {
  if (!data?.pilotEnabled) return false;
  return data.deployed || data.credentials.some((credential) => !credential.revokedAt);
}
