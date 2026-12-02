import { Component, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { TokenStorage } from '../../../../core/auth/token-storage.service';
import { AuthApiService } from '../../../../core/auth/auth-api.service';
import { PermissionsService } from '../../../../core/roles/permissions.service';
import { SubscriptionStatusService } from '../../../../core/auth/subscription-status.service';
import { ToastService } from '../../../../core/toast/toast.service';
import { BillingApiService, SubscriptionTier } from '../../../../core/billing/billing-api.service';
import { ThemeToggleComponent } from '../../../shared/components/theme-toggle/theme-toggle.component';
import { SELF_SERVE_ORDER, TIER_OPTIONS, TierOption } from '../billing/services/billing.utils';

/**
 * Mandatory post-registration gate. Rendered OUTSIDE the v2 shell
 * (same pattern as SubscriptionLocked) — no
 * sidebar/nav — and reached only via planSelectionGuard
 * (core/auth/auth.guard.ts), which sends every nested navigation
 * under the shell here for as long as the org's subscriptionTier is
 * still null (AuthService.register deliberately leaves it unset; see
 * that file's comment).
 *
 * Every self-serve tier is free to pick here — this calls
 * BillingService.selectTrialPlan, not checkout, and the backend only
 * rejects a tier when (a) it's ENTERPRISE or (b) the org's current
 * usage doesn't already fit it. A brand-new org has zero usage
 * (nothing has been created yet), so in practice every self-serve
 * tier is selectable — there is no "current tier" to compare against
 * and no upgrade/downgrade direction restriction the way /billing has
 * once an org is actually paying (see isUpgradeTarget there).
 *
 * Owner vs. staff: identical reasoning to SubscriptionLocked — if a
 * staff login somehow lands here before the owner has picked a plan,
 * they see a plain "ask the owner" message instead of a picker they
 * have no authority to act on (selectTrialPlan is effectively an
 * owner-only business decision, even though nothing stops the
 * backend route itself from accepting any authenticated user —
 * enforced here purely as a UX guardrail, matching how /billing
 * already gates staff out via ownerGuard).
 */
@Component({
  selector: 'app-v2-select-plan-page',
  imports: [DecimalPipe, NzButtonModule, NzIconModule, ThemeToggleComponent],
  templateUrl: './select-plan-page.component.html',
})
export class V2SelectPlanPageComponent {
  private router = inject(Router);
  private tokenStorage = inject(TokenStorage);
  private authApi = inject(AuthApiService);
  private permissions = inject(PermissionsService);
  private subscriptionStatus = inject(SubscriptionStatusService);
  private billingApi = inject(BillingApiService);
  private toast = inject(ToastService);

  readonly isOwner = this.tokenStorage.isOwner();
  // ENTERPRISE is never self-serve/choosable here — shown separately
  // below the grid as a "contact us" strip instead.
  readonly tiers: TierOption[] = TIER_OPTIONS.filter((t) => SELF_SERVE_ORDER.includes(t.tier));
  selecting = signal<SubscriptionTier | null>(null);

  choose(tier: SubscriptionTier): void {
    if (!this.isOwner || this.selecting()) {
      return;
    }
    this.selecting.set(tier);
    this.billingApi.selectTrialPlan(tier).subscribe({
      next: () => {
        this.selecting.set(null);
        // Make the very next navigation's planSelectionGuard check see
        // the freshly chosen tier instead of the still-null cached one.
        this.subscriptionStatus.invalidate();
        this.toast.success(`Your free trial is on ${tier}.`);
        this.router.navigateByUrl('/dashboard');
      },
      error: (err) => {
        this.selecting.set(null);
        this.toast.error(err?.error?.message ?? 'Could not start your trial on this plan.');
      },
    });
  }

  logout(): void {
    this.authApi.logout().subscribe({ next: () => {}, error: () => {} });
    this.tokenStorage.clear();
    this.permissions.clear();
    this.subscriptionStatus.clear();
    this.router.navigateByUrl('/login');
  }
}
