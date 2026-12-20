import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

import { ToastService } from '../../../../core/toast/toast.service';
import {
  BillingApiService,
  BillingCycle,
  SubscriptionEvent,
  SubscriptionSummary,
  SubscriptionTier,
} from '../../../../core/billing/billing-api.service';
import { SubscriptionStatusService } from '../../../../core/auth/subscription-status.service';
import { environment } from '../../../../../environments/environment';
import { BillingHistoryModalComponent } from './components/billing-history-modal.component';
import { CYCLE_OPTIONS, SELF_SERVE_ORDER, STATUS_LABELS, TIER_OPTIONS, TierOption, billedPriceForCycle, cycleDiscountBadge, monthlyEquivalentForCycle, overageMessage } from './services/billing.utils';
import { TierOverage } from '../../../../core/billing/billing-api.service';

/** Owner-only screen for the organization's OWN FitNexus subscription
 * (NOT the separate member-payment flow, and NOT Plans/Offers — the
 * gym's own membership plans for ITS customers). Shows the current
 * plan/trial and its expiry, and lets the owner upgrade to a higher
 * tier via Cashfree's hosted checkout — strictly upgrade-only, no
 * downgrade path once paying, matching the backend exactly
 * (BillingService.checkout throws if the target tier isn't strictly
 * higher — see SELF_SERVE_TIER_ORDER on the backend). While still on
 * the free trial, the trial's tier can move freely in either
 * direction as long as the target tier still fits the org's current
 * usage (selectPlan / BillingService.selectTrialPlan).
 *
 * Separate, not-yet-migrated screens — /select-plan (chosen at
 * signup/guard-redirect, before an org has any tier) and
 * /subscription-locked (the hard lockout wall once expired) — are
 * route-guard driven (see auth.guard.ts / SubscriptionStatusService)
 * and are not linked to from this page at all, so nothing here
 * navigates into them. */
@Component({
  selector: 'app-v2-billing-page',
  imports: [
    DecimalPipe, FormsModule, NzAlertModule, NzButtonModule, NzIconModule, NzInputNumberModule,
    NzSkeletonModule, NzTagModule, NzTooltipModule, BillingHistoryModalComponent,
  ],
  templateUrl: './billing-page.component.html',
})
export class V2BillingPageComponent implements OnInit {
  private billingApi = inject(BillingApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private subscriptionStatus = inject(SubscriptionStatusService);

  // The test-only Reset button must never render in a production
  // build, regardless of cashfreeMode (that's the payment gateway's
  // own sandbox/production setting, not a deployment-environment
  // flag — the two can drift independently, e.g. a prod deploy that
  // hasn't flipped cashfreeMode yet). environment.production is the
  // one authoritative "is this a production build" signal, set by
  // Angular's fileReplacements at build time, so it's checked
  // directly rather than inferred from cashfreeMode. Still
  // double-checked server-side in BillingService.resetToTrial (hard
  // 403s once CASHFREE_ENV=PROD there), which is the real gate — this
  // is purely about not showing a button real customers should never
  // see.
  readonly isTestEnvironment = !environment.production && environment.cashfreeMode === 'sandbox';
  resetting = signal(false);
  // Days-remaining input next to the reset button — defaults to a
  // fresh 30-day trial (matching the backend's own default when
  // `days` is omitted); 1-3 for watching the dashboard countdown tick
  // down, 0 or negative to jump straight to "already expired".
  testTrialDays = signal(30);
  syncing = signal(false);

  loading = signal(true);
  status = signal<SubscriptionSummary | null>(null);
  billingCycle = signal<BillingCycle>('MONTHLY');
  checkingOutTier = signal<SubscriptionTier | null>(null);

  tiers: TierOption[] = TIER_OPTIONS;
  statusLabels = STATUS_LABELS;
  // Which self-serve tiers fit this org's current usage (branches/
  // members/employees already created) — see
  // BillingApiService.eligibleTiers. A brand-new org with no usage
  // yet has every tier eligible; an org that's grown past a smaller
  // tier's caps has that tier (and anything below it) disabled, with
  // a reason shown instead of a silent greyed-out button.
  eligibleTierSet = signal<Set<SubscriptionTier>>(new Set());
  // Per-category overage breakdown for every tier — keyed so a
  // downgrade click can show "remove 1 branch and 3 members" instead
  // of just a generic "doesn't fit" message. Populated from the same
  // eligibleTiers call as eligibleTierSet above.
  private overageByTier = new Map<SubscriptionTier, TierOverage>();
  selectingPlanTier = signal<SubscriptionTier | null>(null);
  history = signal<SubscriptionEvent[]>([]);
  historyLoading = signal(true);
  historyVisible = signal(false);
  private historyLoaded = false;

  // Exposed for the template (Infinity isn't accessible from an Angular
  // template expression otherwise).
  readonly Infinity = Infinity;

  ngOnInit(): void {
    // Landed here straight off Cashfree's hosted checkout
    // (/billing?checkout=return — see BillingController.return) —
    // reconcile with Cashfree's own source of truth immediately
    // instead of waiting on a webhook that may never reach this
    // environment (see BillingService.syncFromCashfree).
    if (this.route.snapshot.queryParamMap.get('checkout') === 'return') {
      this.syncing.set(true);
      this.billingApi.sync().subscribe({
        next: (s) => {
          this.syncing.set(false);
          this.status.set(s);
          this.loading.set(false);
          this.subscriptionStatus.invalidate();
          this.toast.success('Your plan has been updated.');
          // Drop the query param so a refresh doesn't re-trigger this.
          this.router.navigate([], { relativeTo: this.route, queryParams: {} });
        },
        error: () => {
          this.syncing.set(false);
          this.load();
        },
      });
      return;
    }

    this.load();
  }

  // TEST-ONLY — see BillingApiService.resetToTrial / the backend's
  // BillingService.resetToTrial for why this is safe to leave wired
  // up (it no-ops with a 403 once CASHFREE_ENV=PROD).
  onTestTrialDaysInput(value: number | null): void {
    this.testTrialDays.set(value ?? 0);
  }

  // "Reset to free trial" — always a fresh 30-day trial, regardless
  // of whatever's currently typed in the days input (also resets that
  // input back to 30 so it stays a sensible starting point for the
  // other button).
  resetToFreshTrial(): void {
    this.testTrialDays.set(30);
    this.resetting.set(true);
    this.billingApi.resetToTrial().subscribe({
      next: (s) => {
        this.resetting.set(false);
        this.status.set(s);
        this.subscriptionStatus.invalidate();
        this.toast.success('Reset back to a fresh free trial.');
      },
      error: (err) => {
        this.resetting.set(false);
        this.toast.error(err?.error?.message ?? 'Could not reset.');
      },
    });
  }

  // "Set" — uses whatever's typed in the days input, for dialing the
  // trial down to a small or already-expired number for testing.
  resetToTrial(): void {
    const days = this.testTrialDays();
    this.resetting.set(true);
    this.billingApi.resetToTrial(days).subscribe({
      next: (s) => {
        this.resetting.set(false);
        this.status.set(s);
        this.subscriptionStatus.invalidate();
        this.toast.success(
          days <= 0 ? 'Trial backdated — now showing as already expired.' : `Trial set to ${days} day${days === 1 ? '' : 's'} remaining.`,
        );
      },
      error: (err) => {
        this.resetting.set(false);
        this.toast.error(err?.error?.message ?? 'Could not reset.');
      },
    });
  }

  load(): void {
    this.loading.set(true);
    this.billingApi.status().subscribe({
      next: (s) => {
        this.loading.set(false);
        this.status.set(s);
        this.subscriptionStatus.invalidate();
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Could not load subscription status.');
      },
    });
    this.billingApi.eligibleTiers().subscribe({
      next: (rows) => {
        this.eligibleTierSet.set(new Set(rows.filter((r) => r.eligible).map((r) => r.tier)));
        this.overageByTier = new Map(rows.map((r) => [r.tier, r.overage]));
      },
      // Fails open — an org whose eligibility check errored shouldn't
      // have every tier look disabled; worst case a pick that doesn't
      // actually fit still 403s server-side with a clear message.
      error: () => this.eligibleTierSet.set(new Set(this.tiers.map((t) => t.tier))),
    });
  }

  /** Does this tier's limits actually cover what the org already has?
   * Independent of upgrade-direction — a brand-new TRIALING org can
   * freely move between any two usage-fitting tiers, up or down. */
  fitsUsage(tier: SubscriptionTier): boolean {
    return this.eligibleTierSet().has(tier);
  }

  // Loaded lazily — only fetched the first time the owner opens the
  // history modal, not on every page load.
  loadHistory(): void {
    this.historyLoading.set(true);
    this.billingApi.history().subscribe({
      next: (rows) => {
        this.historyLoading.set(false);
        this.historyLoaded = true;
        this.history.set(rows);
      },
      error: () => this.historyLoading.set(false),
    });
  }

  openHistory(): void {
    this.historyVisible.set(true);
    if (!this.historyLoaded) {
      this.loadHistory();
    }
  }

  // Still on the free trial — plan changes here are free (select-
  // trial-plan), not a Cashfree checkout, and can move up OR down as
  // long as the target tier fits current usage (fitsUsage above).
  isTrialing(): boolean {
    return this.status()?.status === 'TRIALING';
  }

  // Once actually paying, self-serve stays strictly upgrade-only —
  // mirrors SELF_SERVE_TIER_ORDER validation on the backend so the
  // button disables itself instead of letting the owner hit a 403.
  isUpgradeTarget(tier: SubscriptionTier): boolean {
    if (tier === 'ENTERPRISE') return false;
    if (!this.fitsUsage(tier)) return false;
    const current = this.status()?.tier;
    if (!current) return true;
    return SELF_SERVE_ORDER.indexOf(tier) > SELF_SERVE_ORDER.indexOf(current);
  }

  // Selectable right now via the free trial-plan switch — any tier
  // that fits current usage, not just a higher one.
  isTrialSelectable(tier: SubscriptionTier): boolean {
    return tier !== 'ENTERPRISE' && this.fitsUsage(tier);
  }

  // Once actually paying, a LOWER tier than the current one is always
  // offered as a downgrade candidate — whether or not it currently
  // fits. Clicking it either proceeds (if it fits) or shows what needs
  // cleaning up first (see downgrade() below); it's never just a
  // disabled dead end.
  isDowngradeTarget(tier: SubscriptionTier): boolean {
    if (tier === 'ENTERPRISE') return false;
    if (this.isTrialing()) return false;
    const current = this.status()?.tier;
    if (!current) return false;
    return SELF_SERVE_ORDER.indexOf(tier) < SELF_SERVE_ORDER.indexOf(current);
  }

  selectPlan(tier: SubscriptionTier): void {
    this.selectingPlanTier.set(tier);
    this.billingApi.selectTrialPlan(tier).subscribe({
      next: () => {
        this.selectingPlanTier.set(null);
        this.toast.success(`Your trial is now on ${tier}.`);
        this.load();
      },
      error: (err) => {
        this.selectingPlanTier.set(null);
        this.toast.error(err?.error?.message ?? 'Could not switch plans.');
      },
    });
  }

  readonly cycleOptions = CYCLE_OPTIONS;

  billedPriceOf(monthly: number | null): number | null {
    return billedPriceForCycle(monthly, this.billingCycle());
  }

  // What a tier works out to per month at the currently-selected
  // cycle — the discount saving expressed the way a buyer actually
  // reads it, rather than making them do the division themselves.
  monthlyEquivalentOf(monthly: number | null): number | null {
    return monthlyEquivalentForCycle(monthly, this.billingCycle());
  }

  discountBadgeFor(cycle: BillingCycle): string | null {
    return cycleDiscountBadge(cycle);
  }

  isCurrentTier(tier: SubscriptionTier): boolean {
    return this.status()?.tier === tier;
  }

  // The org's own current tier, but expired — whether that's a
  // never-converted TRIALING org past its trial end date, or a paid
  // org whose last charge/mandate failed. Previously this tier's
  // button just stayed disabled as "Current plan" with no way to pay
  // again for it — checkout() itself has no same-tier restriction, so
  // this only needed a frontend button, not a backend change.
  isRenewTarget(tier: SubscriptionTier): boolean {
    return this.isCurrentTier(tier) && !!this.status()?.isExpired;
  }

  statusLabel(): string {
    const s = this.status()?.status;
    return s ? (this.statusLabels[s] ?? s) : 'Unknown';
  }

  // nz-tag color for the current status badge.
  statusColor(): string {
    const s = this.status();
    if (s?.isExpired) return 'red';
    if (s?.status === 'PAST_DUE') return 'orange';
    if (s?.status === 'TRIALING') return 'blue';
    return 'green';
  }

  expiryLabel(): string {
    const s = this.status();
    const date = s?.currentPeriodEnd ?? s?.trialEndsAt;
    if (!date) return '—';
    return new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  daysRemaining(): number | null {
    const s = this.status();
    const date = s?.currentPeriodEnd ?? s?.trialEndsAt;
    if (!date) return null;
    const ms = new Date(date).getTime() - Date.now();
    return Math.ceil(ms / (24 * 60 * 60 * 1000));
  }

  // Visual-only progress bar for the trial/billing-period countdown —
  // clamps to [0, 100] and assumes a 30-day window (TRIAL_DAYS on the
  // backend) for trial, or just shows a generic "time remaining" feel
  // for a paid period since a paid cycle's full length isn't sent down
  // today (currentPeriodEnd only). Good enough for an at-a-glance
  // indicator, not meant to be exact for paid cycles.
  daysRemainingPercent(): number {
    const days = this.daysRemaining();
    if (days === null) return 0;
    const windowDays = 30;
    return Math.max(0, Math.min(100, (days / windowDays) * 100));
  }

  upgrade(tier: SubscriptionTier): void {
    if (tier === 'ENTERPRISE') {
      this.toast.success('Enterprise is arranged directly with us — please contact support to discuss your plan.');
      return;
    }
    this.checkingOutTier.set(tier);
    this.billingApi.checkout(tier, this.billingCycle()).subscribe({
      next: async (res) => {
        try {
          const { load } = await import('@cashfreepayments/cashfree-js');
          const cashfree = await load({ mode: environment.cashfreeMode });
          // Cashfree's own parameter name is `subsSessionId`, not
          // `subscriptionSessionId` — see cashfree-js.d.ts for why
          // getting this wrong looks like an infinite "loading" state
          // rather than an obvious error.
          const result = await cashfree.subscriptionsCheckout({
            subsSessionId: res.subscriptionSessionId,
            redirectTarget: '_self',
          });
          if (result?.error) {
            this.checkingOutTier.set(null);
            this.toast.error(result.error.message || 'Could not open the payment page. Please try again.');
            return;
          }
          // subscriptionsCheckout navigates the tab away on success, so
          // normally nothing after this line ever runs — this only
          // executes if it resolved without actually redirecting
          // (e.g. the user cancelled on Cashfree's page), so the
          // button shouldn't keep spinning forever in that case.
          this.checkingOutTier.set(null);
        } catch (err) {
          console.error('Cashfree checkout failed to open', err);
          this.checkingOutTier.set(null);
          this.toast.error('Could not open the payment page. Please try again.');
        }
      },
      error: (err) => {
        this.checkingOutTier.set(null);
        this.toast.error(err?.error?.message ?? 'Could not start checkout.');
      },
    });
  }

  // A downgrade target that doesn't currently fit never silently does
  // nothing — clicking it always tells the owner exactly what to go
  // clean up (which branches/members/employees to remove or move)
  // before trying again. Fits automatically re-check every time this
  // page loads (load()'s eligibleTiers call), so there's no separate
  // "recheck" step — just come back and click Downgrade again.
  downgrade(tier: SubscriptionTier): void {
    if (this.fitsUsage(tier)) {
      this.upgrade(tier);
      return;
    }
    const overage = this.overageByTier.get(tier);
    const tierLabel = this.tiers.find((t) => t.tier === tier)?.label ?? tier;
    const message = overage ? overageMessage(tierLabel, overage) : null;
    this.toast.error(message ?? `${tierLabel} doesn't cover what your organization already has.`);
  }
}
