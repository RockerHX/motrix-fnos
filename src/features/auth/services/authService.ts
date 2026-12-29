import { httpGet, httpGetBlob, httpPost, httpPut } from "../../../services/http";
import type { AuthStatus, ChangePasswordRequest } from "../types";

const publicRequest = { handleUnauthorized: false, includeAuth: false } as const;

export function getAuthStatus() {
  return httpGet<AuthStatus>("/api/auth/status", { handleUnauthorized: false });
}

export function loginAuth(password: string) {
  return httpPost<AuthStatus>("/api/auth/login", { password }, publicRequest);
}

export function downloadLoginDiagnostic() {
  return httpGetBlob("/api/auth/login-diagnostic", publicRequest);
}

export function logoutAuth() {
  return httpPost<void>("/api/auth/logout");
}

export function changeAuthPassword(payload: ChangePasswordRequest) {
  return httpPut<AuthStatus>("/api/auth/password", payload, publicRequest);
}

export function updateSessionDuration(sessionDurationSeconds: number) {
  return httpPut<AuthStatus>("/api/auth/session-duration", { sessionDurationSeconds });
}
