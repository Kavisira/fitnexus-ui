import { Component, inject, model, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzTagModule } from 'ng-zorro-antd/tag';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TokenStorage } from '../../../../core/auth/token-storage.service';
import { ToastService } from '../../../../core/toast/toast.service';
import { OrganizationApiService, OrganizationFullProfile } from '../../../../core/organization/organization-api.service';
import { TIER_OPTIONS } from '../../../features/auth/billing/services/billing.utils';

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  BRANCH_MANAGER: 'Branch Manager',
  TRAINER: 'Trainer',
  FRONT_DESK: 'Front Desk',
};

/** The "Profile" item in the v2 header's avatar popup menu opens this — a
 * pure info panel: the logged-in user's own identity at the top, then
 * everything about the organization (OrganizationApiService.mine()),
 * including its subscription snapshot. Settings/Deployed-version/Logout are
 * separate items in that same popup menu, not buttons inside this dialog —
 * this is display-only aside from the one "Go to Billing" shortcut, which is
 * specific to what's shown here. Direct migration of the old
 * shared/org-info-dialog (PrimeNG p-dialog) onto nz-modal + Tailwind — every
 * field it showed is preserved here. */
@Component({
  selector: 'app-org-info-dialog',
  imports: [CommonModule, NzModalModule, NzButtonModule, NzIconModule, NzAvatarModule, NzTagModule, TranslatePipe],
  template: `
    <nz-modal
      [(nzVisible)]="visible"
      nzTitle=""
      [nzFooter]="null"
      nzWidth="30rem"
      [nzBodyStyle]="{ 'max-height': 'calc(100vh - 48px)', 'overflow-y': 'auto', padding: '0' }"
      (nzOnCancel)="close()"
      (nzAfterOpen)="onShow()"
    >
      <ng-container *nzModalContent>
        <div class="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 shrink-0">
            <span nz-icon nzType="idcard" class="text-base text-blue-600 dark:text-blue-400"></span>
          </span>
          <div class="flex-1 min-w-0 flex flex-col">
            <span class="text-sm font-bold text-gray-800 dark:text-gray-100">{{ 'orgInfoDialog.title' | translate }}</span>
            <span class="text-xs text-gray-400 dark:text-gray-500">{{ 'orgInfoDialog.organization' | translate }}</span>
          </div>
        </div>

        <div class="p-3 bg-gray-50/60 dark:bg-gray-950/40 space-y-3">
          <!-- Your profile -->
          <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-3">
            <div class="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-2">
              {{ 'orgInfoDialog.yourProfile' | translate }}
            </div>
            <div class="flex items-center gap-3">
              <nz-avatar [nzText]="userInitial" nzSize="large" class="!bg-blue-600 !text-white font-semibold shrink-0"></nz-avatar>
              <div class="flex flex-col gap-1 min-w-0">
                <span class="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{{ userEmail }}</span>
                <nz-tag class="!m-0 w-fit">{{ userRoleLabel }}</nz-tag>
              </div>
            </div>
          </div>

          <!-- Organization -->
          <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-3">
            <div class="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-2">
              {{ 'orgInfoDialog.organization' | translate }}
            </div>

            @if (loading()) {
              <p class="text-sm text-gray-400 dark:text-gray-500 m-0">{{ 'common.loading' | translate }}</p>
            } @else if (org(); as o) {
              <div class="flex flex-col divide-y divide-gray-100 dark:divide-gray-700/60">
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.orgName' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.name }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.ownerName' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.ownerName }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.orgEmail' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.email }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.orgPhone' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.phone }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.orgStatus' | translate }}</span>
                  <nz-tag class="!m-0" [nzColor]="o.status === 'ACTIVE' ? 'green' : 'orange'">
                    {{ (o.status === 'ACTIVE' ? 'orgInfoDialog.statusActive' : 'orgInfoDialog.statusNotActive') | translate }}
                  </nz-tag>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.branchCount' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.branchCount }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.memberSince' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.createdAt | date: 'mediumDate' }}</span>
                </div>
              </div>

              <div class="my-2.5 h-px bg-gray-100 dark:bg-gray-700/60"></div>

              <div class="flex flex-col divide-y divide-gray-100 dark:divide-gray-700/60">
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.plan' | translate }}</span>
                  @if (o.subscriptionTier) {
                    <span class="flex items-center gap-1.5">
                      <span class="flex items-center justify-center w-5 h-5 rounded-md bg-blue-50 dark:bg-blue-900/30">
                        <span nz-icon [nzType]="tierIcon(o.subscriptionTier)" class="!text-[11px] text-blue-600 dark:text-blue-300"></span>
                      </span>
                      <span class="text-sm font-semibold text-gray-800 dark:text-gray-100">{{ tierLabel(o.subscriptionTier) }}</span>
                    </span>
                  } @else {
                    <span class="text-sm text-right text-gray-400 dark:text-gray-500">{{ 'orgInfoDialog.noPlanYet' | translate }}</span>
                  }
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.subscriptionStatus' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ subStatusKey(o.subscriptionStatus) | translate }}</span>
                </div>
                @if (o.billingCycle) {
                  <div class="flex items-center justify-between gap-3 py-1.5">
                    <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.billingCycle' | translate }}</span>
                    <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.billingCycle }}</span>
                  </div>
                }
                @if (o.subscriptionStatus === 'TRIALING' && o.trialEndsAt) {
                  <div class="flex items-center justify-between gap-3 py-1.5">
                    <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.trialEndsAt' | translate }}</span>
                    <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.trialEndsAt | date: 'mediumDate' }}</span>
                  </div>
                }
                @if (o.subscriptionStatus !== 'TRIALING' && o.currentPeriodEnd) {
                  <div class="flex items-center justify-between gap-3 py-1.5">
                    <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'orgInfoDialog.renewsOn' | translate }}</span>
                    <span class="text-sm text-right text-gray-800 dark:text-gray-100">{{ o.currentPeriodEnd | date: 'mediumDate' }}</span>
                  </div>
                }
              </div>

              @if (isOwner) {
                <button nz-button nzType="default" nzBlock class="!mt-3" (click)="goToBilling()">
                  {{ 'orgInfoDialog.goToBilling' | translate }}
                </button>
              }
            }
          </div>
        </div>
      </ng-container>
    </nz-modal>
  `,
})
export class OrgInfoDialog {
  private tokenStorage = inject(TokenStorage);
  private toast = inject(ToastService);
  private organizationApi = inject(OrganizationApiService);
  private router = inject(Router);

  visible = model(false);

  org = signal<OrganizationFullProfile | null>(null);
  loading = signal(false);
  private loaded = false;

  get userEmail(): string {
    return this.tokenStorage.getEmail() ?? '';
  }

  get userInitial(): string {
    return (this.userEmail || 'U').charAt(0).toUpperCase();
  }

  get userRoleLabel(): string {
    const role = this.tokenStorage.getRole();
    return role ? (ROLE_LABELS[role] ?? role) : '';
  }

  get isOwner(): boolean {
    return this.tokenStorage.isOwner();
  }

  onShow(): void {
    if (!this.loaded) {
      this.load();
    }
  }

  load(): void {
    this.loading.set(true);
    this.organizationApi.mine().subscribe({
      next: (org) => {
        this.loading.set(false);
        this.loaded = true;
        this.org.set(org);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Could not load organization details.');
      },
    });
  }

  tierLabel(tier: string | null): string {
    return TIER_OPTIONS.find((t) => t.tier === tier)?.label ?? tier ?? '';
  }

  tierIcon(tier: string | null): string {
    return TIER_OPTIONS.find((t) => t.tier === tier)?.icon ?? 'star';
  }

  // Maps the raw backend enum to the orgInfoDialog.subStatus* i18n key
  // — can't just string-concat the enum (it's SCREAMING_CASE, the key
  // suffixes are PascalCase).
  subStatusKey(status: string): string {
    const key: Record<string, string> = {
      TRIALING: 'orgInfoDialog.subStatusTrialing',
      ACTIVE: 'orgInfoDialog.subStatusActive',
      PAST_DUE: 'orgInfoDialog.subStatusPastDue',
      CANCELLED: 'orgInfoDialog.subStatusCancelled',
      EXPIRED: 'orgInfoDialog.subStatusExpired',
    };
    return key[status] ?? status;
  }

  close(): void {
    this.visible.set(false);
  }

  goToBilling(): void {
    this.visible.set(false);
    this.router.navigateByUrl('/billing');
  }
}
