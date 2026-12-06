import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { TokenStorage } from './token-storage.service';
import { decodeJwt } from './jwt-utils';
import { AuthApiService } from './auth-api.service';
import { PermissionsService } from '../roles/permissions.service';
import { SubscriptionStatusService } from './subscription-status.service';
import { ToastService } from '../toast/toast.service';

// Tuned per the "lets discuss" round with the product owner:
// - 2 minutes before the token actually expires is when we start
//   caring at all (REFRESH_THRESHOLD_MS).
// - "Active" means something happened in the last minute
//   (ACTIVITY_RECENCY_MS) — an actively-working user keeps getting
//   silently refreshed and never sees anything.
// - An idle user gets a 60-second "still there?" warning
//   (WARNING_COUNTDOWN_SECONDS) before being logged out — the
//   originally-proposed 10 seconds was judged too easy to miss.
// "Remember me" (30-day) sessions are deliberately NOT special-cased
// anywhere here: their expiry is never within REFRESH_THRESHOLD_MS of
// "now" during a normal session, so tick() below just never does
// anything for them — no separate code path needed.
const TICK_MS = 10_000;
const REFRESH_THRESHOLD_MS = 2 * 60 * 1000;
const ACTIVITY_RECENCY_MS = 60 * 1000;
const WARNING_COUNTDOWN_SECONDS = 60;

const ACTIVITY_EVENTS = ['click', 'keydown', 'mousemove', 'scroll', 'touchstart'] as const;

/** Keeps an actively-used session alive across its 30-minute token
 * lifetime, and only interrupts with a warning if the user has
 * actually gone idle — see the doc comment above and the "Automatic
 * Session Expiration" bug writeup this was built from. Started once
 * from the root App component; everything else is self-contained —
 * nothing to inject elsewhere except the small warning modal that
 * reads `showWarning`/`secondsLeft` off this service directly. */
@Injectable({ providedIn: 'root' })
export class SessionKeepaliveService {
  private tokenStorage = inject(TokenStorage);
  private authApi = inject(AuthApiService);
  private permissions = inject(PermissionsService);
  private subscriptionStatus = inject(SubscriptionStatusService);
  private toast = inject(ToastService);
  private router = inject(Router);

  readonly showWarning = signal(false);
  readonly secondsLeft = signal(WARNING_COUNTDOWN_SECONDS);

  private started = false;
  private lastActivityAt = Date.now();
  private refreshing = false;
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private countdownHandle: ReturnType<typeof setInterval> | null = null;

  /** Idempotent — safe to call once from App's constructor regardless
   * of whether a session exists yet; the tick itself is a no-op
   * without a token, and starts caring the moment one appears (login,
   * or resuming an existing one on page reload). */
  start(): void {
    if (this.started) return;
    this.started = true;

    const markActive = () => {
      this.lastActivityAt = Date.now();
    };
    for (const event of ACTIVITY_EVENTS) {
      document.addEventListener(event, markActive, { passive: true });
    }

    this.tickHandle = setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    // The warning is already up and running its own 1s countdown —
    // nothing more for the 10s tick to do until that resolves.
    if (this.showWarning() || this.refreshing) return;

    const token = this.tokenStorage.get();
    if (!token) return;

    const exp = decodeJwt(token)?.exp;
    if (!exp) return;

    const msUntilExpiry = exp * 1000 - Date.now();
    if (msUntilExpiry <= 0 || msUntilExpiry > REFRESH_THRESHOLD_MS) {
      // Already expired (the HTTP interceptor's existing 401 handling
      // covers that case on the next request) or not close enough yet
      // — nothing to do on this tick.
      return;
    }

    const idleFor = Date.now() - this.lastActivityAt;
    if (idleFor < ACTIVITY_RECENCY_MS) {
      this.silentlyRefresh();
    } else {
      this.openWarning();
    }
  }

  private silentlyRefresh(): void {
    this.refreshing = true;
    this.authApi.refreshToken().subscribe({
      next: (res) => {
        this.tokenStorage.set(res.accessToken);
        this.refreshing = false;
      },
      // Leave it alone on failure — the token may just be genuinely
      // dead already, in which case the next real API call's 401 will
      // go through the normal interceptor flow and log out with the
      // usual message instead of this silently duplicating it.
      error: () => {
        this.refreshing = false;
      },
    });
  }

  private openWarning(): void {
    this.showWarning.set(true);
    this.secondsLeft.set(WARNING_COUNTDOWN_SECONDS);
    this.countdownHandle = setInterval(() => {
      const next = this.secondsLeft() - 1;
      if (next <= 0) {
        this.stopCountdown();
        this.forceLogout('You were signed out after being inactive for a while.');
        return;
      }
      this.secondsLeft.set(next);
    }, 1000);
  }

  private stopCountdown(): void {
    if (this.countdownHandle) {
      clearInterval(this.countdownHandle);
      this.countdownHandle = null;
    }
  }

  /** Bound to the warning modal's "Keep me signed in" button. */
  keepWorking(): void {
    this.stopCountdown();
    this.authApi.refreshToken().subscribe({
      next: (res) => {
        this.tokenStorage.set(res.accessToken);
        this.lastActivityAt = Date.now();
        this.showWarning.set(false);
      },
      error: () => {
        this.forceLogout('Your session could not be renewed — please log in again.');
      },
    });
  }

  private forceLogout(message: string): void {
    this.showWarning.set(false);
    this.tokenStorage.clear();
    this.permissions.clear();
    this.subscriptionStatus.clear();
    this.toast.warn(message, 'Signed out');
    this.router.navigate(['/login']);
  }
}
