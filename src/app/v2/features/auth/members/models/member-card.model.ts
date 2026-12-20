import { Member, MemberMetricEntry } from '../../../../../core/members/member-api.service';
import { currencySymbol } from '../../../../../core/constants/currencies';

export interface MemberCard {
  member: Member;
  ageLabel: string;
  priceLabel: string;
  latest: MemberMetricEntry | null;
  branchLabel: string;
  planLabel: string;
  emailLabel: string;
  sourceLabel: string;
  paymentModeLabel: string;
  bloodGroupLabel: string;
  // Table "Expires" column — plain formatted endDate, plus whether
  // it's actually in the past (used to highlight the row, independent
  // of member.status — an admin may not have run the renewal/expiry
  // flow yet, so a still-ACTIVE member can already be past their
  // endDate).
  expiryLabel: string;
  isExpired: boolean;
  // Table "Balance Due" column — totalPayable (plan price + PT add-on
  // total, same convention as calculateTotalPayable on the form side)
  // minus amountPaid; null amountPaid means "paid in full" (see the
  // Member.amountPaid doc comment in schema.prisma), so balance is 0
  // in that case rather than the whole price.
  balanceDueLabel: string;
  hasBalanceDue: boolean;
}

export function calculateAge(dobStr: string | null | undefined): string {
  if (!dobStr) return '-';
  const dob = new Date(dobStr);
  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  const hadBirthday =
    now.getMonth() > dob.getMonth() ||
    (now.getMonth() === dob.getMonth() && now.getDate() >= dob.getDate());
  if (!hadBirthday) years -= 1;
  return `${years}`;
}

export function formatMemberPrice(member: Member): string {
  const sym = currencySymbol(member.branch?.currency);
  const num = Number(member.price ?? 0);
  return `${sym}${num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

/** Plan price + PT add-on total (ptTotal, already server-computed) —
 * same "what was actually charged" total the invoice/renewal flow
 * uses, not just the bare plan price. */
function totalPayableFor(member: Member): number {
  const base = Number(member.price ?? 0);
  const pt = member.hasPersonalTrainer ? Number(member.ptTotal ?? 0) : 0;
  return base + pt;
}

export function buildMemberCard(member: Member): MemberCard {
  const sym = currencySymbol(member.branch?.currency);
  const total = totalPayableFor(member);
  const paid = member.amountPaid === null ? total : Number(member.amountPaid);
  const due = Math.max(0, Math.round((total - paid) * 100) / 100);

  const endDate = new Date(member.endDate);
  const isExpired = !Number.isNaN(endDate.getTime()) && endDate.getTime() < new Date().setHours(0, 0, 0, 0);

  return {
    member,
    ageLabel: calculateAge(member.dateOfBirth),
    priceLabel: formatMemberPrice(member),
    latest: member.metricEntries?.[0] ?? null,
    branchLabel: member.branch?.location ?? '—',
    planLabel: member.plan?.name ?? '—',
    emailLabel: member.email ?? '—',
    sourceLabel: member.source ?? '—',
    paymentModeLabel: member.paymentMode ?? '—',
    bloodGroupLabel: member.bloodGroup ?? '—',
    expiryLabel: Number.isNaN(endDate.getTime())
      ? '—'
      : endDate.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }),
    isExpired,
    balanceDueLabel: `${sym}${due.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`,
    hasBalanceDue: due > 0,
  };
}
