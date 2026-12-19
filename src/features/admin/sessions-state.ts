/**
 * Sessions list (docs/api-contract.md backend-missing / not-wired):
 * the backend has no sessions-list endpoint for account or staff.
 * Demo mode shows the labelled sample sessions with sample revoke
 * actions. Configured mode must never present sample sessions, a
 * fake "0 live sessions" count, or "everyone is signed out" — the
 * count is unknown, the panel says the list is unavailable, and the
 * working alternatives are: revoke the current session via
 * POST /auth/logout, or deactivate a staff member (which revokes
 * all of their sessions server-side).
 */
export interface SessionsPanelState {
  statValue: string;
  statNote: string;
  emptyTitle: string;
  emptyLine: string;
  /** Configured mode: offer revoke-current-session via logout. */
  canRevokeCurrent: boolean;
}

export function sessionsPanelState(input: {
  isSample: boolean;
  sessionCount: number;
}): SessionsPanelState {
  if (input.isSample) {
    return {
      statValue: String(input.sessionCount),
      statNote: "Across all devices",
      emptyTitle: "No live sessions",
      emptyLine: "Everyone is signed out. New sign-ins will appear here.",
      canRevokeCurrent: false,
    };
  }
  return {
    statValue: "—",
    statNote: "Session list not available from the backend",
    emptyTitle: "Session list unavailable",
    emptyLine:
      "The backend does not expose a live-sessions list yet, so other devices cannot be shown or revoked from here. You can sign out this device below, and deactivating a staff member above revokes all of their sessions immediately.",
    canRevokeCurrent: true,
  };
}
