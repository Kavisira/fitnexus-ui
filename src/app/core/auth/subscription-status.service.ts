import { Injectable, inject, signal } from '@angular/core';
import { Observable, of, map, tap, catchError } from 'rxjs';

import { BillingApiService, SubscriptionTier } from '../billing/billing-api.service';

/** In-memory cache of "is this org's subscription currently expired",
 * backing the hard-lockout route guard (see subscriptionGuard in
 * auth.guard.ts). Re-fetches /billing/status at most once every
 * REFRESH_MS rather than on every single navigation, but still
 * refreshes often enough to catch an org expiring mid-session (not
 * just at next login) — see the "insist to pay" hard-lockout design
 * discussion this was built for.
 *
 * Deliberately separate from PermissionsService's own cache — this is
 * billing state, not the role/screen permission matrix, and the two
 * invalidate on entirely different events (a billing action vs. a
 * role change). */
@Injectable({ providedIn: 'root' })
export class SubscriptionStatusService {
  private billingApi = inject(BillingApiService);

  private loaded = false;
  private loadedAt = 0;
  private readonly REFRESH_MS = 2 * 60 * 1000;

  readonly isExpired = signal(false);

  /** Null until a tier has actually been chosen (either at checkout or
   * via /select-plan's selectTrialPlan call) — a brand-new org has no
   * tier at all, which is exactly what planSelectionGuard checks for. */
  readonly tier = signal<SubscriptionTier | null>(null);

  /** Returns the cached value when it's still fresh, otherwise fetches
   * /billing/status first. Fails OPEN on a network hiccup — never lock
   * someone out of the app just because this one status check's
   * request failed (same reasoning as firstBranchGuard's catchError). */
  ensureLoaded(): Observable<boolean> {
    if (this.loaded && Date.now() - this.loadedAt < this.REFRESH_MS) {
      return of(this.isExpired());
    }
    return this.billingApi.status().pipe(
      tap((summary) => {
        this.isExpired.set(summary.isExpired);
        this.tier.set(summary.tier);
        this.loaded = true;
        this.loadedAt = Date.now();
      }),
      map(() => this.isExpired()),
      catchError(() => of(this.isExpired())),
    );
  }

  /** Same freshness/caching behavior as ensureLoaded(), but resolves to
   * whether a plan still needs to be chosen (tier === null) — what
   * planSelectionGuard actually needs. Shares the same cache window so
   * the two guards don't double-fetch /billing/status on one navigation.
   *
   * Resolves to `undefined` (NOT null) when a request fails before this
   * has ever successfully loaded even once this session — distinct from
   * a confirmed `null` tier (a real org that genuinely hasn't picked a
   * plan yet). Without this distinction, the `tier` signal's untouched
   * default (null) was indistinguishable from "we checked and there
   * really is no plan", so a single flaky/slow /billing/status call
   * right after login (network hiccup, a cold-starting free-tier
   * backend, ...) could wrongly bounce an already-active org to
   * /select-plan. A stale-but-real cached value (`loaded` already true,
   * just refreshing in the background) still falls back to itself on
   * error exactly as before — only the "never successfully loaded yet"
   * case changes. planSelectionGuard's `tier === null` check already
   * treats `undefined` as "let them through", same as any other real
   * tier, with no change needed there. */
  ensureTierLoaded(): Observable<SubscriptionTier | null | undefined> {
    if (this.loaded && Date.now() - this.loadedAt < this.REFRESH_MS) {
      return of(this.tier());
    }
    const hadLoadedBefore = this.loaded;
    return this.billingApi.status().pipe(
      tap((summary) => {
        this.isExpired.set(summary.isExpired);
        this.tier.set(summary.tier);
        this.loaded = true;
        this.loadedAt = Date.now();
      }),
      map(() => this.tier()),
      catchError(() => of(hadLoadedBefore ? this.tier() : undefined)),
    );
  }

  /** Forces the next ensureLoaded() call to re-fetch rather than use
   * the cached value — call this right after a billing action
   * (checkout/sync/reset-trial) completes, so the very next navigation
   * reflects the new state instead of waiting out REFRESH_MS. */
  invalidate(): void {
    this.loaded = false;
  }

  /** Resets to the logged-out default — called on logout/session
   * replacement, same spots that already call PermissionsService.clear(). */
  clear(): void {
    this.loaded = false;
    this.isExpired.set(false);
    this.tier.set(null);
  }
}
