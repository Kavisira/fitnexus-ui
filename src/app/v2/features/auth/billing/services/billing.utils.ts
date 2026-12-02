import { BillingCycle, SubscriptionEvent, SubscriptionTier, TierOverage } from '../../../../../core/billing/billing-api.service';

export interface TierOption {
  tier: SubscriptionTier;
  label: string;
  tagline: string;
  icon: string;
  monthlyPriceInr: number | null;
  maxBranches: number;
  maxMembers: number;
  maxEmployees: number;
  biometricAttendance: boolean;
  popular?: boolean;
}

// Mirrors billing.constants.ts on the backend exactly — this is display
// data only (what the pricing cards show); the backend is the only
// place that actually enforces prices/limits, so a mismatch here is
// cosmetic, never a security issue.
export const TIER_OPTIONS: TierOption[] = [
  { tier: 'STARTER', label: 'Starter', tagline: 'A single branch just getting started', icon: 'home', monthlyPriceInr: 700, maxBranches: 1, maxMembers: 300, maxEmployees: 5, biometricAttendance: false },
  { tier: 'PLUS', label: 'Plus', tagline: 'A second branch and more staff on payroll', icon: 'bank', monthlyPriceInr: 1300, maxBranches: 2, maxMembers: 800, maxEmployees: 12, biometricAttendance: false },
  { tier: 'GROWTH', label: 'Growth', tagline: 'Biometric attendance and room to add branches', icon: 'line-chart', monthlyPriceInr: 2500, maxBranches: 3, maxMembers: 2000, maxEmployees: 25, biometricAttendance: true, popular: true },
  { tier: 'PRO', label: 'Pro', tagline: 'For an established, growing multi-branch chain', icon: 'star', monthlyPriceInr: 4500, maxBranches: 5, maxMembers: 5000, maxEmployees: 60, biometricAttendance: true },
  { tier: 'SCALE', label: 'Scale', tagline: 'Our largest self-serve plan', icon: 'crown', monthlyPriceInr: 7000, maxBranches: 10, maxMembers: 10000, maxEmployees: 150, biometricAttendance: true },
  { tier: 'ENTERPRISE', label: 'Enterprise', tagline: 'Custom limits, tailored to your chain', icon: 'global', monthlyPriceInr: null, maxBranches: Infinity, maxMembers: Infinity, maxEmployees: Infinity, biometricAttendance: true },
];

export const SELF_SERVE_ORDER: SubscriptionTier[] = TIER_OPTIONS.filter((t) => t.tier !== 'ENTERPRISE').map((t) => t.tier);

export const STATUS_LABELS: Record<string, string> = {
  TRIALING: 'Free trial',
  ACTIVE: 'Active',
  PAST_DUE: 'Payment overdue',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

// Mirrors billing.constants.ts's priceForCycle on the backend — the
// actual total charged for one billing period at this cycle.
// QUARTERLY has no discount (a shorter commitment, not a saving);
// HALF_YEARLY is 1 month free (5/6), ANNUAL is 2 months free (10/12) —
// same discount ratio, just scaled to the commitment length.
export function billedPriceForCycle(monthly: number | null, cycle: BillingCycle): number | null {
  if (monthly === null) return null;
  switch (cycle) {
    case 'ANNUAL': return monthly * 10;
    case 'HALF_YEARLY': return monthly * 5;
    case 'QUARTERLY': return monthly * 3;
    default: return monthly;
  }
}

const CYCLE_MONTHS: Record<BillingCycle, number> = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, ANNUAL: 12 };

// What a tier works out to per month at this cycle — the discount
// expressed the way a buyer actually reads it, rather than making them
// divide the billed total themselves.
export function monthlyEquivalentForCycle(monthly: number | null, cycle: BillingCycle): number | null {
  const total = billedPriceForCycle(monthly, cycle);
  if (total === null) return null;
  return Math.round(total / CYCLE_MONTHS[cycle]);
}

// The little "N months free" badge shown next to a discounted cycle —
// null for cycles with no discount (MONTHLY/QUARTERLY).
export function cycleDiscountBadge(cycle: BillingCycle): string | null {
  switch (cycle) {
    case 'ANNUAL': return '2 months free';
    case 'HALF_YEARLY': return '1 month free';
    default: return null;
  }
}

export const CYCLE_OPTIONS: { value: BillingCycle; label: string }[] = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'HALF_YEARLY', label: 'Half-yearly' },
  { value: 'ANNUAL', label: 'Annual' },
];

export function historyDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function historyOutcomeColor(outcome: SubscriptionEvent['outcome']): string {
  if (outcome === 'SUCCESS') return 'green';
  if (outcome === 'FAILED') return 'red';
  return 'blue';
}

export function billingCycleLabel(cycle: BillingCycle | null): string {
  return CYCLE_OPTIONS.find((c) => c.value === cycle)?.label ?? 'Monthly';
}

// Mirrors BillingService's overageMessage on the backend exactly —
// only names categories actually over, "Remove 1 branch and 3 members
// to downgrade to Growth." Null when nothing's over (shouldn't
// normally be called in that case).
export function overageMessage(tierLabel: string, overage: TierOverage): string | null {
  const parts: string[] = [];
  if (overage.branches > 0) parts.push(`${overage.branches} ${overage.branches === 1 ? 'branch' : 'branches'}`);
  if (overage.members > 0) parts.push(`${overage.members} ${overage.members === 1 ? 'member' : 'members'}`);
  if (overage.employees > 0) parts.push(`${overage.employees} ${overage.employees === 1 ? 'employee' : 'employees'}`);
  if (overage.biometricConflict) parts.push('biometric attendance (turn off your biometric device(s) first)');
  if (parts.length === 0) return null;
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Remove ${joined} to downgrade to ${tierLabel}.`;
}
