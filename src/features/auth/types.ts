export type AuthPhase = "loading" | "unconfigured" | "login" | "ready" | "error";

export interface AuthStatus {
  setupRequired: boolean;
  authenticated: boolean;
  sessionDurationSeconds: number;
  accessToken?: string | null;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export type AuthChannelMessage = { type: "auth-invalidated" } | { type: "auth-updated" };
