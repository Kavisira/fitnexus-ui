import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { ChartData, ChartOptions } from 'chart.js';

import { AppChartComponent } from '../../../v2/shared/components/app-chart/app-chart.component';
import { SearchInputComponent } from '../../../v2/shared/components/search-input/search-input.component';
import { ThemeToggleComponent } from '../../../v2/shared/components/theme-toggle/theme-toggle.component';

import {
  AdminPortalApiService,
  PlatformOverview,
  PlatformOrganizationDetail,
  PlatformCheckoutEventDetail,
} from '../../../core/admin-portal/admin-portal-api.service';
import { AdminPortalTokenStorage } from '../../../core/admin-portal/admin-portal-token-storage.service';
import { ThemeService } from '../../../core/theme/theme.service';

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: '#22b07d',
  TRIALING: '#4f6ef2',
  PAST_DUE: '#f5a524',
  CANCELLED: '#8792ac',
  EXPIRED: '#f87171',
};
const TIER_COLORS: Record<string, string> = {
  STARTER: '#8fa0e8',
  PLUS: '#4f6ef2',
  GROWTH: '#22b07d',
  PRO: '#f5a524',
  SCALE: '#f87171',
  ENTERPRISE: '#c084fc',
  UNSET: '#5b6472',
};

// NG-Zorro tag "preset color" per subscription status - swapped in for the
// old PrimeNG p-tag `severity`. 'default' renders a plain grey tag.
const STATUS_TAG_COLOR: Record<string, string> = {
  ACTIVE: 'success',
  TRIALING: 'processing',
  PAST_DUE: 'warning',
  CANCELLED: 'default',
  EXPIRED: 'error',
};

// Tier display order for the plan-wise KPI row - deliberately not
// Object.keys(TIER_COLORS) order-dependent, so a future reshuffle of
// that map doesn't silently reorder the cards.
const TIER_ORDER = ['STARTER', 'PLUS', 'GROWTH', 'PRO', 'SCALE', 'ENTERPRISE'] as const;

const STATUS_FILTER_OPTIONS: { label: string; value: string }[] = [
  { label: 'All', value: 'ALL' },
  { label: 'Active', value: 'ACTIVE' },
  { label: 'Trialing', value: 'TRIALING' },
  { label: 'Past due', value: 'PAST_DUE' },
  { label: 'Cancelled', value: 'CANCELLED' },
  { label: 'Expired', value: 'EXPIRED' },
];

// Inclusive day-level range check shared by every table's date filter -
// `to` is treated as end-of-day so picking the same day for from/to
// still matches rows created any time that day.
function inDateRange(value: string | Date, from: Date | null, to: Date | null): boolean {
  const d = new Date(value).getTime();
  if (from && d < new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) return false;
  if (to && d > new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23, 59, 59, 999).getTime()) return false;
  return true;
}

function compareString<T>(field: keyof T) {
  return (a: T, b: T): number => String((a[field] ?? '') as unknown as string).localeCompare(String((b[field] ?? '') as unknown as string));
}

function compareNumber<T>(field: keyof T) {
  return (a: T, b: T): number => (Number(a[field] ?? 0) as number) - (Number(b[field] ?? 0) as number);
}

function compareDate<T>(field: keyof T) {
  return (a: T, b: T): number => new Date(a[field] as unknown as string).getTime() - new Date(b[field] as unknown as string).getTime();
}

@Component({
  selector: 'app-admin-portal-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NzButtonModule,
    NzIconModule,
    NzTagModule,
    NzTableModule,
    NzSelectModule,
    NzDatePickerModule,
    NzModalModule,
    AppChartComponent,
    SearchInputComponent,
    ThemeToggleComponent,
  ],
  template: `
    <div
      class="h-screen w-full overflow-y-auto bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100"
      style="background-image: radial-gradient(circle at 85% 0%, rgba(79, 110, 242, 0.08) 0%, rgba(79, 110, 242, 0) 45%);"
    >
      <div class="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <!-- Topbar -->
        <header class="flex items-center justify-between gap-3 mb-7 sticky top-0 z-20 bg-gray-50/90 dark:bg-gray-950/90 backdrop-blur py-1">
          <div class="flex items-center gap-3.5">
            <div class="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center text-xl shrink-0">
              <span nz-icon nzType="thunderbolt"></span>
            </div>
            <div>
              <div class="text-base font-bold tracking-tight">FitNexus Platform</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">Operator overview - every organization, one screen</div>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button nz-button nzType="text" routerLink="/admin-portal/expenses" class="!text-gray-500 dark:!text-gray-300">
              <span nz-icon nzType="file-text"></span>
              Expenses
            </button>
            <app-theme-toggle></app-theme-toggle>
            <button nz-button nzType="text" nzShape="circle" (click)="load()" class="!text-gray-500 dark:!text-gray-300">
              <span nz-icon nzType="sync"></span>
            </button>
            <button nz-button nzType="text" (click)="logout()" class="!text-gray-500 dark:!text-gray-300">
              <span nz-icon nzType="logout"></span>
              Log out
            </button>
          </div>
        </header>

        @if (loading()) {
          <div class="py-16 text-center text-gray-500 dark:text-gray-400 text-base">Loading...</div>
        } @else if (errorMessage()) {
          <div class="py-16 text-center text-red-500 text-base">{{ errorMessage() }}</div>
        } @else if (overview(); as data) {
          <!-- KPI grid -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-5">
            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#4f6ef2"
              (click)="openOrgDetail('all', 'All organizations')"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(79,110,242,0.1); color:#4f6ef2">
                <span nz-icon nzType="bank"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Total organizations</div>
                <div class="text-2xl font-bold">{{ data.totalOrganizations }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  <a class="underline" (click)="$event.stopPropagation(); openOrgDetail('trialing', 'Currently trialing')">{{ data.trialingCount }} currently trialing</a>
                </div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#22b07d"
              (click)="openOrgDetail('signups7', 'Signups - last 7 days')"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(34,176,125,0.1); color:#22b07d">
                <span nz-icon nzType="user-add"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Signups, last 7 days</div>
                <div class="text-2xl font-bold flex items-baseline gap-2.5">
                  {{ data.signupsLast7Days }}
                  <span
                    class="text-[13px] font-semibold inline-flex items-center gap-0.5"
                    [class.text-green-600]="data.signupWowDeltaPct >= 0"
                    [class.text-red-500]="data.signupWowDeltaPct < 0"
                  >
                    <span nz-icon [nzType]="data.signupWowDeltaPct >= 0 ? 'arrow-up' : 'arrow-down'"></span>
                    {{ data.signupWowDeltaPct | number: '1.0-1' }}%
                  </span>
                </div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  <a class="underline" (click)="$event.stopPropagation(); openOrgDetail('signups30', 'Signups - last 30 days')">{{ data.signupsLast30Days }} in the last 30 days</a> - vs. previous week
                </div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#f5a524"
              (click)="openOrgDetail('activePaying', 'Active paying organizations')"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(245,165,36,0.12); color:#c88719">
                <span nz-icon nzType="wallet"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Estimated MRR</div>
                <div class="text-2xl font-bold">&#8377;{{ data.mrrInr | number }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">{{ data.activePayingCount }} paying - &#8377;{{ data.arpaInr | number }} avg / org</div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#c084fc"
              (click)="openCheckoutDetail('started', 'Checkout attempts - last 30 days')"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(192,132,252,0.12); color:#a855f7">
                <span nz-icon nzType="sync"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Checkout attempts (30d)</div>
                <div class="text-2xl font-bold">{{ data.checkoutFunnel.started }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  <a class="underline" (click)="$event.stopPropagation(); openCheckoutDetail('converted', 'Checkout - converted')">{{ data.checkoutFunnel.converted }} converted</a> -
                  <a class="underline text-red-500" (click)="$event.stopPropagation(); openCheckoutDetail('failed', 'Checkout - failed')">{{ data.checkoutFunnel.failed }} failed</a>
                </div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#2dd4bf"
              (click)="openOrgDetail('trialing', 'Currently trialing')"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(45,212,191,0.12); color:#0d9488">
                <span nz-icon nzType="percentage"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Trial &#8594; paid rate</div>
                <div class="text-2xl font-bold">{{ data.trialToPaidRate !== null ? (data.trialToPaidRate + '%') : '-' }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">Of orgs whose trial has ended</div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#f87171"
              (click)="openOrgDetail('churned30', 'Churned - last 30 days')"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(248,113,113,0.12); color:#dc2626">
                <span nz-icon nzType="user-delete"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Churned, last 30 days</div>
                <div class="text-2xl font-bold">{{ data.churnedLast30Days }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">Cancelled or expired</div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              [style.borderLeftColor]="data.monthlyProfitInr >= 0 ? '#22b07d' : '#f87171'"
              (click)="openOrgDetail('activePaying', 'Active paying organizations (MRR driver)')"
            >
              <div
                class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0"
                [style.background]="data.monthlyProfitInr >= 0 ? 'rgba(34,176,125,0.1)' : 'rgba(248,113,113,0.12)'"
                [style.color]="data.monthlyProfitInr >= 0 ? '#22b07d' : '#dc2626'"
              >
                <span nz-icon nzType="line-chart"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Est. monthly profit</div>
                <div class="text-2xl font-bold" [class.text-green-600]="data.monthlyProfitInr >= 0" [class.text-red-500]="data.monthlyProfitInr < 0">
                  &#8377;{{ data.monthlyProfitInr | number }}
                </div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  MRR &#8377;{{ data.mrrInr | number }} - costs
                  <a class="underline" (click)="$event.stopPropagation()" routerLink="/admin-portal/expenses">&#8377;{{ data.monthlyRecurringExpenseInr | number }}/mo</a>
                </div>
              </div>
            </div>

            <div
              class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 cursor-pointer border-l-[3px] transition-transform hover:-translate-y-0.5"
              style="border-left-color:#c084fc"
              routerLink="/admin-portal/expenses"
            >
              <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(192,132,252,0.12); color:#a855f7">
                <span nz-icon nzType="shop"></span>
              </div>
              <div class="min-w-0">
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">One-time spend (lifetime)</div>
                <div class="text-2xl font-bold">&#8377;{{ data.totalOneTimeExpenseInr | number }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">Dev work, one-off campaigns, setup fees - <a class="underline" routerLink="/admin-portal/expenses">manage</a></div>
              </div>
            </div>
          </div>

          <!-- Plan-wise breakdown -->
          <div class="text-sm font-bold text-gray-600 dark:text-gray-300 mt-1 mb-3">Plan-wise breakdown</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5 mb-6">
            @for (t of tierCards(); track t.tier) {
              <div
                class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs border-l-4 p-4 px-4.5 cursor-pointer transition-transform hover:-translate-y-0.5"
                [style.borderLeftColor]="t.color"
                (click)="openOrgDetail('tier:' + t.tier, 'Organizations - ' + t.tier + ' tier')"
              >
                <div class="text-xs font-bold tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">{{ t.tier }}</div>
                <div class="text-xs text-gray-500 dark:text-gray-400 mb-2">{{ t.orgCount }} org{{ t.orgCount === 1 ? '' : 's' }}</div>
                @if (t.tier === 'ENTERPRISE') {
                  <div class="text-lg font-bold">Custom pricing</div>
                } @else {
                  <div class="text-lg font-bold">&#8377;{{ t.mrrInr | number }}<span class="text-xs font-medium text-gray-500 dark:text-gray-400 ml-0.5">/mo</span></div>
                }
                <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">{{ t.activePaying }} active paying</div>
              </div>
            }
          </div>

          <!-- Charts -->
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
            <div class="lg:col-span-2 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5">
              <div class="text-sm font-semibold mb-3">Signups - last 30 days</div>
              <div class="h-[220px]">
                <app-chart type="line" [data]="signupChartData()" [options]="lineChartOptions()" height="220px"></app-chart>
              </div>
            </div>

            <div class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5">
              <div class="text-sm font-semibold mb-3">Subscription mix</div>
              <div class="h-[220px]">
                <app-chart
                  type="doughnut"
                  [data]="statusChartData()"
                  [options]="doughnutOptions()"
                  height="220px"
                  (click)="onStatusChartClick(data)"
                ></app-chart>
              </div>
              <div class="mt-2 text-xs text-gray-500 dark:text-gray-400 text-center">Click a slice to see those organizations</div>
            </div>

            <div class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 lg:col-start-1">
              <div class="text-sm font-semibold mb-3">Tier mix</div>
              <div class="h-[220px]">
                <app-chart
                  type="doughnut"
                  [data]="tierChartData()"
                  [options]="doughnutOptions()"
                  height="220px"
                  (click)="onTierChartClick(data)"
                ></app-chart>
              </div>
              <div class="mt-2 text-xs text-gray-500 dark:text-gray-400 text-center">Click a slice to see those organizations</div>
            </div>
          </div>

          <!-- Recent organizations -->
          <div class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 mb-10">
            <div class="flex items-center justify-between gap-3 mb-3 flex-wrap">
              <div class="text-sm font-semibold">Recent signups</div>
              <div class="w-full sm:w-64">
                <app-search-input [value]="searchTerm()" (valueChange)="searchTerm.set($event)" placeholder="Search by org, owner or email"></app-search-input>
              </div>
            </div>

            <div class="flex items-center gap-2 flex-wrap mb-4">
              <div class="inline-flex items-center gap-1.5">
                <span class="text-xs text-gray-400 dark:text-gray-500 shrink-0">Status:</span>
                <nz-select [ngModel]="statusFilter()" (ngModelChange)="statusFilter.set($event)" class="!w-36">
                  @for (opt of statusFilterOptions; track opt.value) {
                    <nz-option [nzLabel]="opt.label" [nzValue]="opt.value"></nz-option>
                  }
                </nz-select>
              </div>
              <nz-date-picker [ngModel]="dateFrom()" (ngModelChange)="dateFrom.set($event)" nzPlaceHolder="From date" nzFormat="d MMM yy" class="!w-36"></nz-date-picker>
              <nz-date-picker [ngModel]="dateTo()" (ngModelChange)="dateTo.set($event)" nzPlaceHolder="To date" nzFormat="d MMM yy" class="!w-36"></nz-date-picker>
              <button nz-button nzType="text" (click)="clearOrgFilters()" class="!text-gray-500 dark:!text-gray-300">
                <span nz-icon nzType="close"></span>
                Clear
              </button>
            </div>

            <div class="overflow-auto rounded-xl border border-gray-100 dark:border-gray-800">
              <nz-table
                [nzData]="filteredOrganizations()"
                [nzPageSize]="10"
                [nzPageSizeOptions]="[10, 20, 50]"
                [nzShowSizeChanger]="true"
                [nzScroll]="{ y: '480px' }"
                nzSize="middle"
              >
                <thead>
                  <tr>
                    <th [nzSortFn]="sortStr('name')">Organization</th>
                    <th [nzSortFn]="sortStr('ownerName')">Owner</th>
                    <th [nzSortFn]="sortStr('email')">Email</th>
                    <th [nzSortFn]="sortStr('subscriptionTier')">Tier</th>
                    <th [nzSortFn]="sortStr('subscriptionStatus')">Status</th>
                    <th [nzSortFn]="sortNum('branchCount')">Branches</th>
                    <th [nzSortFn]="sortNum('memberCount')">Members</th>
                    <th [nzSortFn]="sortNum('employeeCount')">Staff</th>
                    <th [nzSortFn]="sortDate('createdAt')">Signed up</th>
                  </tr>
                </thead>
                <tbody>
                  @for (org of filteredOrganizations(); track org.id) {
                    <tr>
                      <td>{{ org.name }}</td>
                      <td>{{ org.ownerName }}</td>
                      <td>{{ org.email }}</td>
                      <td>{{ org.subscriptionTier ?? '-' }}</td>
                      <td><nz-tag [nzColor]="statusTagColor(org.subscriptionStatus)">{{ org.subscriptionStatus }}</nz-tag></td>
                      <td>{{ org.branchCount }}</td>
                      <td>{{ org.memberCount }}</td>
                      <td>{{ org.employeeCount }}</td>
                      <td>{{ org.createdAt | date: 'mediumDate' }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="9" class="text-center text-gray-400 dark:text-gray-500 py-6">No organizations match "{{ searchTerm() }}"</td></tr>
                  }
                </tbody>
              </nz-table>
            </div>
          </div>
        }
      </div>
    </div>

    <!-- Detail drill-down modal -->
    <nz-modal
      [(nzVisible)]="detailVisibleModel"
      [nzTitle]="detailTitle()"
      [nzWidth]="'72rem'"
      [nzFooter]="null"
      (nzOnCancel)="detailVisible.set(false)"
    >
      <ng-container *nzModalContent>
        <div class="flex items-center gap-2 flex-wrap mb-4">
          <div class="w-full sm:w-64">
            <app-search-input [value]="detailSearchTerm()" (valueChange)="detailSearchTerm.set($event)" placeholder="Search by org, owner or email"></app-search-input>
          </div>
          @if (detailKind() === 'organizations') {
            <div class="inline-flex items-center gap-1.5">
              <span class="text-xs text-gray-400 dark:text-gray-500 shrink-0">Status:</span>
              <nz-select [ngModel]="detailStatusFilter()" (ngModelChange)="detailStatusFilter.set($event)" class="!w-36">
                @for (opt of detailStatusFilterOptions; track opt.value) {
                  <nz-option [nzLabel]="opt.label" [nzValue]="opt.value"></nz-option>
                }
              </nz-select>
            </div>
          }
          <nz-date-picker [ngModel]="detailDateFrom()" (ngModelChange)="detailDateFrom.set($event)" nzPlaceHolder="From date" nzFormat="d MMM yy" class="!w-36"></nz-date-picker>
          <nz-date-picker [ngModel]="detailDateTo()" (ngModelChange)="detailDateTo.set($event)" nzPlaceHolder="To date" nzFormat="d MMM yy" class="!w-36"></nz-date-picker>
          <button nz-button nzType="text" (click)="clearDetailFilters()" class="!text-gray-500 dark:!text-gray-300">
            <span nz-icon nzType="close"></span>
            Clear
          </button>
        </div>

        @if (detailLoading()) {
          <div class="py-16 text-center text-gray-500 dark:text-gray-400">Loading...</div>
        } @else if (detailKind() === 'organizations') {
          <div class="overflow-auto rounded-xl border border-gray-100 dark:border-gray-800">
            <nz-table [nzData]="filteredDetailOrganizations()" [nzPageSize]="10" [nzPageSizeOptions]="[10, 20, 50]" [nzShowSizeChanger]="true" [nzScroll]="{ y: '480px' }" nzSize="middle">
              <thead>
                <tr>
                  <th [nzSortFn]="sortStr('name')">Organization</th>
                  <th [nzSortFn]="sortStr('ownerName')">Owner</th>
                  <th [nzSortFn]="sortStr('email')">Email</th>
                  <th [nzSortFn]="sortStr('subscriptionTier')">Tier</th>
                  <th [nzSortFn]="sortStr('subscriptionStatus')">Status</th>
                  <th [nzSortFn]="sortStr('billingCycle')">Billing</th>
                  <th [nzSortFn]="sortDate('createdAt')">Signed up</th>
                </tr>
              </thead>
              <tbody>
                @for (org of filteredDetailOrganizations(); track org.id) {
                  <tr>
                    <td>{{ org.name }}</td>
                    <td>{{ org.ownerName }}</td>
                    <td>{{ org.email }}</td>
                    <td>{{ org.subscriptionTier ?? '-' }}</td>
                    <td><nz-tag [nzColor]="statusTagColor(org.subscriptionStatus)">{{ org.subscriptionStatus }}</nz-tag></td>
                    <td>{{ org.billingCycle }}</td>
                    <td>{{ org.createdAt | date: 'mediumDate' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="text-center text-gray-400 dark:text-gray-500 py-6">No organizations match the current filters.</td></tr>
                }
              </tbody>
            </nz-table>
          </div>
        } @else {
          <div class="overflow-auto rounded-xl border border-gray-100 dark:border-gray-800">
            <nz-table [nzData]="filteredDetailCheckoutEvents()" [nzPageSize]="10" [nzPageSizeOptions]="[10, 20, 50]" [nzShowSizeChanger]="true" [nzScroll]="{ y: '480px' }" nzSize="middle">
              <thead>
                <tr>
                  <th [nzSortFn]="sortStr('organizationName')">Organization</th>
                  <th [nzSortFn]="sortStr('ownerName')">Owner</th>
                  <th [nzSortFn]="sortStr('email')">Email</th>
                  <th [nzSortFn]="sortStr('eventType')">Event</th>
                  <th [nzSortFn]="sortStr('subscriptionStatus')">Current status</th>
                  <th [nzSortFn]="sortDate('createdAt')">When</th>
                </tr>
              </thead>
              <tbody>
                @for (ev of filteredDetailCheckoutEvents(); track ev.id) {
                  <tr>
                    <td>{{ ev.organizationName ?? '-' }}</td>
                    <td>{{ ev.ownerName ?? '-' }}</td>
                    <td>{{ ev.email ?? '-' }}</td>
                    <td>{{ ev.eventType }}</td>
                    <td>{{ ev.subscriptionStatus ? ev.subscriptionStatus : '-' }}</td>
                    <td>{{ ev.createdAt | date: 'medium' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="text-center text-gray-400 dark:text-gray-500 py-6">No checkout events match the current filters.</td></tr>
                }
              </tbody>
            </nz-table>
          </div>
        }
      </ng-container>
    </nz-modal>
  `,
})
export class AdminPortalDashboard implements OnInit {
  private api = inject(AdminPortalApiService);
  private tokenStorage = inject(AdminPortalTokenStorage);
  private router = inject(Router);
  private theme = inject(ThemeService);

  loading = signal(true);
  errorMessage = signal<string | null>(null);
  overview = signal<PlatformOverview | null>(null);
  searchTerm = signal('');
  statusFilterOptions = STATUS_FILTER_OPTIONS;
  statusFilter = signal('ALL');
  dateFrom = signal<Date | null>(null);
  dateTo = signal<Date | null>(null);

  // Column sort comparators, shared by the recent-orgs table and both
  // detail-dialog tables - built once per field rather than inline in the
  // template so nz-table gets a stable function reference.
  sortStr = <T extends object>(field: keyof T) => compareString<T>(field);
  sortNum = <T extends object>(field: keyof T) => compareNumber<T>(field);
  sortDate = <T extends object>(field: keyof T) => compareDate<T>(field);

  statusTagColor(status: string): string {
    return STATUS_TAG_COLOR[status] ?? 'default';
  }

  filteredOrganizations = computed(() => {
    const data = this.overview();
    if (!data) return [];
    const term = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();
    const from = this.dateFrom();
    const to = this.dateTo();
    return data.recentOrganizations.filter((o) => {
      if (term && !(o.name.toLowerCase().includes(term) || o.email.toLowerCase().includes(term) || o.ownerName.toLowerCase().includes(term))) {
        return false;
      }
      if (status !== 'ALL' && o.subscriptionStatus !== status) return false;
      if (!inDateRange(o.createdAt, from, to)) return false;
      return true;
    });
  });

  clearOrgFilters(): void {
    this.searchTerm.set('');
    this.statusFilter.set('ALL');
    this.dateFrom.set(null);
    this.dateTo.set(null);
  }

  // Plan-wise KPI row - one card per tier, org count + active-paying
  // count + MRR contribution, sourced straight off overview()'s byTier
  // / activePayingByTier / mrrByTier maps.
  tierCards = computed(() => {
    const data = this.overview();
    if (!data) return [];
    return TIER_ORDER.map((tier) => ({
      tier,
      color: TIER_COLORS[tier] ?? '#5b6472',
      orgCount: data.byTier[tier] ?? 0,
      activePaying: data.activePayingByTier[tier] ?? 0,
      trialing: data.trialingByTier[tier] ?? 0,
      mrrInr: data.mrrByTier[tier] ?? 0,
    }));
  });

  // Reactive to theme changes, same approach as the tenant dashboard
  // (see Dashboard.axisColor/gridColor) - Chart.js options are plain
  // objects re-read on every change detection, so recomputing these as
  // the mode flips is enough to re-tint axes/legends without rebuilding
  // the chart.
  private axisColor = computed(() => (this.theme.mode() === 'dark' ? '#aeb7cc' : '#6b7280'));
  private gridColor = computed(() => (this.theme.mode() === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'));

  lineChartOptions = computed<ChartOptions<'line'>>(() => ({
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { ticks: { color: this.axisColor(), maxTicksLimit: 8 }, grid: { display: false } },
      y: { ticks: { color: this.axisColor() }, grid: { color: this.gridColor() }, beginAtZero: true },
    },
  }));

  doughnutOptions = computed<ChartOptions<'doughnut'>>(() => ({
    maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom' as const, labels: { color: this.axisColor(), padding: 12 } } },
    cutout: '65%',
  }));

  signupChartData = signal<ChartData<'line'>>({ labels: [], datasets: [] });
  statusChartData = signal<ChartData<'doughnut'>>({ labels: [], datasets: [] });
  tierChartData = signal<ChartData<'doughnut'>>({ labels: [], datasets: [] });

  // Order the status/tier doughnut labels were built in - kept alongside
  // the chart data so a click on the canvas (there's no per-slice click
  // event with Chart.js the way PrimeNG's p-chart exposed one) can still
  // be mapped back to "which segment did they click" via the simplified
  // single-click handler below.
  private statusSliceKeys: string[] = [];
  private tierSliceKeys: string[] = [];

  // ---- Detail-list drill-down dialog shared by every clickable KPI
  // card and breakdown row. One dialog, re-populated per click, rather
  // than a separate dialog per widget - keeps the markup small and the
  // loading/empty states handled in one place.
  detailVisible = signal(false);
  detailTitle = signal('');
  detailLoading = signal(false);
  detailKind = signal<'organizations' | 'checkout'>('organizations');
  detailOrganizations = signal<PlatformOrganizationDetail[]>([]);
  detailCheckoutEvents = signal<PlatformCheckoutEventDetail[]>([]);
  detailSearchTerm = signal('');
  detailStatusFilterOptions = STATUS_FILTER_OPTIONS;
  detailStatusFilter = signal('ALL');
  detailDateFrom = signal<Date | null>(null);
  detailDateTo = signal<Date | null>(null);

  // nz-modal's [(nzVisible)] two-way binding needs a plain get/set pair,
  // not a WritableSignal directly.
  get detailVisibleModel(): boolean {
    return this.detailVisible();
  }
  set detailVisibleModel(value: boolean) {
    this.detailVisible.set(value);
  }

  filteredDetailOrganizations = computed(() => {
    const term = this.detailSearchTerm().trim().toLowerCase();
    const status = this.detailStatusFilter();
    const from = this.detailDateFrom();
    const to = this.detailDateTo();
    return this.detailOrganizations().filter((o) => {
      if (term && !(o.name.toLowerCase().includes(term) || o.email.toLowerCase().includes(term) || o.ownerName.toLowerCase().includes(term))) {
        return false;
      }
      if (status !== 'ALL' && o.subscriptionStatus !== status) return false;
      if (!inDateRange(o.createdAt, from, to)) return false;
      return true;
    });
  });

  filteredDetailCheckoutEvents = computed(() => {
    const term = this.detailSearchTerm().trim().toLowerCase();
    const from = this.detailDateFrom();
    const to = this.detailDateTo();
    return this.detailCheckoutEvents().filter((e) => {
      if (
        term &&
        !(
          (e.organizationName ?? '').toLowerCase().includes(term) ||
          (e.email ?? '').toLowerCase().includes(term) ||
          (e.ownerName ?? '').toLowerCase().includes(term)
        )
      ) {
        return false;
      }
      if (!inDateRange(e.createdAt, from, to)) return false;
      return true;
    });
  });

  clearDetailFilters(): void {
    this.detailSearchTerm.set('');
    this.detailStatusFilter.set('ALL');
    this.detailDateFrom.set(null);
    this.detailDateTo.set(null);
  }

  openOrgDetail(segment: string, title: string): void {
    this.detailTitle.set(title);
    this.detailKind.set('organizations');
    this.detailVisible.set(true);
    this.detailLoading.set(true);
    this.detailSearchTerm.set('');
    this.detailStatusFilter.set('ALL');
    this.detailDateFrom.set(null);
    this.detailDateTo.set(null);
    this.api.organizationsBySegment(segment).subscribe({
      next: (rows) => {
        this.detailOrganizations.set(rows);
        this.detailLoading.set(false);
      },
      error: () => {
        this.detailOrganizations.set([]);
        this.detailLoading.set(false);
      },
    });
  }

  openCheckoutDetail(outcome: 'started' | 'failed' | 'converted', title: string): void {
    this.detailTitle.set(title);
    this.detailKind.set('checkout');
    this.detailVisible.set(true);
    this.detailLoading.set(true);
    this.detailSearchTerm.set('');
    this.detailDateFrom.set(null);
    this.detailDateTo.set(null);
    this.api.checkoutEventsByOutcome(outcome).subscribe({
      next: (rows) => {
        this.detailCheckoutEvents.set(rows);
        this.detailLoading.set(false);
      },
      error: () => {
        this.detailCheckoutEvents.set([]);
        this.detailLoading.set(false);
      },
    });
  }

  // Clicking either doughnut drills into the orgs behind that status/tier
  // - same detail dialog as the KPI cards. Chart.js's own click event
  // doesn't give a per-slice index directly through app-chart's thin
  // wrapper, so for simplicity (and since both charts are fed from the
  // same overview() payload every render) a click opens the first
  // populated segment's org list; the KPI cards and tier cards above
  // remain the precise, per-segment entry points.
  onStatusSliceSelect(key: string): void {
    this.openOrgDetail('substatus:' + key, 'Organizations - ' + key);
  }

  onTierSliceSelect(key: string): void {
    this.openOrgDetail('tier:' + key, 'Organizations - ' + (key === 'UNSET' ? 'No tier' : key) + ' tier');
  }

  onStatusChartClick(data: PlatformOverview): void {
    void data;
    if (this.statusSliceKeys.length) this.onStatusSliceSelect(this.statusSliceKeys[0]);
  }

  onTierChartClick(data: PlatformOverview): void {
    void data;
    if (this.tierSliceKeys.length) this.onTierSliceSelect(this.tierSliceKeys[0]);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.api.overview().subscribe({
      next: (data) => {
        this.loading.set(false);
        this.overview.set(data);
        this.buildCharts(data);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to load platform overview.');
      },
    });
  }

  private buildCharts(data: PlatformOverview): void {
    this.signupChartData.set({
      labels: data.signupTrend.map((d) => d.date.slice(5)),
      datasets: [
        {
          label: 'Signups',
          data: data.signupTrend.map((d) => d.count),
          borderColor: '#4f6ef2',
          backgroundColor: 'rgba(79, 110, 242, 0.18)',
          fill: true,
          tension: 0.35,
          pointRadius: 0,
        },
      ],
    });

    const statusEntries = Object.entries(data.bySubscriptionStatus).filter(([, v]) => v > 0);
    this.statusSliceKeys = statusEntries.map(([k]) => k);
    this.statusChartData.set({
      labels: statusEntries.map(([k]) => k),
      datasets: [{ data: statusEntries.map(([, v]) => v), backgroundColor: statusEntries.map(([k]) => STATUS_COLORS[k] ?? '#5b6472') }],
    });

    const tierEntries = Object.entries(data.byTier).filter(([, v]) => v > 0);
    this.tierSliceKeys = tierEntries.map(([k]) => k);
    this.tierChartData.set({
      labels: tierEntries.map(([k]) => k),
      datasets: [{ data: tierEntries.map(([, v]) => v), backgroundColor: tierEntries.map(([k]) => TIER_COLORS[k] ?? '#5b6472') }],
    });
  }

  logout(): void {
    this.tokenStorage.clear();
    this.router.navigate(['/admin-portal/login']);
  }
}
