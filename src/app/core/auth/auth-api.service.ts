import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { SubscriptionSummary } from '../billing/billing-api.service';

// No subscriptionTier here — registration never chooses a plan.
// planSelectionGuard (auth.guard.ts) forces /select-plan before the
// dashboard is reachable for any org whose tier is still unset; that
// page's own selectTrialPlan call is the only thing that assigns one.
export interface RegisterPayload {
  ownerName: string;
  organizationName: string;
  phone: string;
  email: string;
  password: string;
}

export interface VerifyRegisterOtpPayload {
  email: string;
  emailOtp: string;
  phoneOtp: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

export interface TokenResponse {
  accessToken: string;
  // Present on /login (not /register/verify-otp) — read fresh at
  // login time so an expired subscription can be surfaced immediately
  // rather than discovered later from a failed write (see
  // SubscriptionGuard on the backend for the per-request check that
  // actually blocks actions).
  subscription?: SubscriptionSummary | null;
}

// A branch-selection option on a login shared across more than one
// branch's employee record (see Employee.loginUserId on the backend).
export interface BranchSelectionOption {
  employeeId: string;
  branchName: string;
  role: string;
}

// login() returns this instead of TokenResponse when the identifier's
// login is linked to more than one branch's employee record — no
// token is issued yet, the frontend must show `options` and then call
// selectBranch() with the chosen one.
export interface BranchSelectionRequired {
  requiresBranchSelection: true;
  selectionToken: string;
  options: BranchSelectionOption[];
}

export function isBranchSelectionRequired(
  response: TokenResponse | BranchSelectionRequired,
): response is BranchSelectionRequired {
  return (response as BranchSelectionRequired).requiresBranchSelection === true;
}

export interface MeResponse {
  userId: string;
  name: string;
  email: string;
  role: string;
  branchId: string | null;
  branch: { id: string; location: string } | null;
  employeeId: string | null;
  employeeName: string | null;
  // Powers the dashboard's plan-name + expiry-countdown widget.
  subscription: SubscriptionSummary | null;
}

/** Thin wrapper over the NestJS `/api/auth/*` endpoints — one method per
 * route, matching AuthController exactly. Components stay in charge of
 * loading/error state; this service just does the HTTP call. */
@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private http = inject(HttpClient);
  private base = `${API_BASE_URL}/auth`;

  register(payload: RegisterPayload): Observable<{ userId: string }> {
    return this.http.post<{ userId: string }>(`${this.base}/register`, payload);
  }

  verifyRegisterOtp(payload: VerifyRegisterOtpPayload): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(`${this.base}/register/verify-otp`, payload);
  }

  resendRegisterOtp(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/register/resend-otp`, { email });
  }

  login(payload: LoginPayload): Observable<TokenResponse | BranchSelectionRequired> {
    return this.http.post<TokenResponse | BranchSelectionRequired>(`${this.base}/login`, payload);
  }

  // Step 2 of a multi-branch login — see BranchSelectionRequired's doc
  // comment. Returns a normal TokenResponse, same as a plain login.
  selectBranch(selectionToken: string, employeeId: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(`${this.base}/login/select-branch`, { selectionToken, employeeId });
  }

  forgotPassword(identifier: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/forgot-password`, { identifier });
  }

  resendResetOtp(identifier: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/forgot-password/resend-otp`, { identifier });
  }

  verifyResetOtp(identifier: string, otp: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/forgot-password/verify-otp`, { identifier, otp });
  }

  resetPassword(identifier: string, otp: string, newPassword: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/forgot-password/reset`, {
      identifier,
      otp,
      newPassword,
    });
  }

  /** The logged-in user's own basic profile — name, branch, and linked
   * Employee record if any. Always readable regardless of the
   * permission matrix (it's just your own record), unlike the
   * Branches/Employees list endpoints — screens use this to default
   * "assigned to me" / "my branch" without needing that other read
   * access. */
  me(): Observable<MeResponse> {
    return this.http.get<MeResponse>(`${this.base}/me`);
  }

  /** Silently reissues a fresh 30-minute token for the current
   * session — called by SessionKeepaliveService, never directly by a
   * component. See AuthService.refreshToken's doc comment on the
   * backend for why this always renews the SAME session id instead of
   * minting a new one. */
  refreshToken(): Observable<{ accessToken: string }> {
    return this.http.post<{ accessToken: string }>(`${this.base}/refresh`, {});
  }

  /** Clears this login's server-side session marker so the token being
   * discarded right now can't be reused later, and so logging back in
   * on this same device afterward isn't mistaken for a "signed in
   * elsewhere" kickout (see JwtStrategy.validate on the backend). Best
   * effort — callers clear the local token either way. */
  logout(): Observable<void> {
    return this.http.post<void>(`${this.base}/logout`, {});
  }
}
