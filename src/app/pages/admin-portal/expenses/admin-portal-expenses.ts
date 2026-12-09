import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzAlertModule } from 'ng-zorro-antd/alert';

import { SearchInputComponent } from '../../../v2/shared/components/search-input/search-input.component';
import { ThemeToggleComponent } from '../../../v2/shared/components/theme-toggle/theme-toggle.component';

import {
  AdminPortalApiService,
  PlatformExpense,
  PlatformExpenseCategory,
  PlatformExpenseFrequency,
} from '../../../core/admin-portal/admin-portal-api.service';
import { ConfirmService } from '../../../core/confirm/confirm.service';

const CATEGORY_OPTIONS: { label: string; value: PlatformExpenseCategory }[] = [
  { label: 'Hosting (Vercel/Netlify)', value: 'HOSTING' },
  { label: 'Server (Render/Railway)', value: 'SERVER' },
  { label: 'Database (Supabase/Postgres)', value: 'DATABASE' },
  { label: 'Marketing & ads', value: 'MARKETING' },
  { label: 'Development', value: 'DEVELOPMENT' },
  { label: 'WhatsApp integration', value: 'WHATSAPP' },
  { label: 'Payment gateway fees', value: 'PAYMENT_GATEWAY' },
  { label: 'Other', value: 'OTHER' },
];

const FREQUENCY_OPTIONS: { label: string; value: PlatformExpenseFrequency }[] = [
  { label: 'One-time', value: 'ONE_TIME' },
  { label: 'Monthly', value: 'MONTHLY' },
  { label: 'Annual', value: 'ANNUAL' },
];

// Column sort comparators for nz-table's [nzSortFn] - same small helpers
// used on the dashboard's recent-organizations / detail tables.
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
  selector: 'app-admin-portal-expenses',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    NzButtonModule,
    NzIconModule,
    NzTagModule,
    NzTableModule,
    NzSelectModule,
    NzDatePickerModule,
    NzModalModule,
    NzInputModule,
    NzInputNumberModule,
    NzAlertModule,
    SearchInputComponent,
    ThemeToggleComponent,
  ],
  template: `
    <div class="h-screen w-full overflow-y-auto bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      <div class="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <!-- Topbar -->
        <header class="flex items-center justify-between gap-3 mb-7 sticky top-0 z-20 bg-gray-50/90 dark:bg-gray-950/90 backdrop-blur py-1">
          <div class="flex items-center gap-3.5">
            <div class="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center text-xl shrink-0">
              <span nz-icon nzType="thunderbolt"></span>
            </div>
            <div>
              <div class="text-base font-bold tracking-tight">FitNexus Platform</div>
              <div class="text-xs text-gray-500 dark:text-gray-400">Running-the-business costs - hosting, marketing, dev, everything</div>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <button nz-button nzType="text" routerLink="/admin-portal/overview" class="!text-gray-500 dark:!text-gray-300">
              <span nz-icon nzType="left"></span>
              Overview
            </button>
            <app-theme-toggle></app-theme-toggle>
          </div>
        </header>

        @if (errorMessage()) {
          <nz-alert nzType="error" [nzMessage]="errorMessage()" nzShowIcon class="w-full mb-5 block"></nz-alert>
        }

        <!-- KPI grid -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <div
            class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 border-l-[3px]"
            style="border-left-color:#f87171"
          >
            <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(248,113,113,0.12); color:#dc2626">
              <span nz-icon nzType="wallet"></span>
            </div>
            <div class="min-w-0">
              <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">Monthly recurring cost</div>
              <div class="text-2xl font-bold">&#8377;{{ monthlyRecurringTotal() | number: '1.0-0' }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">Monthly + (annual &#247; 12)</div>
            </div>
          </div>
          <div
            class="flex gap-3.5 items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 border-l-[3px]"
            style="border-left-color:#c084fc"
          >
            <div class="w-10 h-10 rounded-[10px] flex items-center justify-center text-lg shrink-0" style="background: rgba(192,132,252,0.12); color:#a855f7">
              <span nz-icon nzType="shop"></span>
            </div>
            <div class="min-w-0">
              <div class="text-xs text-gray-500 dark:text-gray-400 mb-1.5">One-time spend (lifetime)</div>
              <div class="text-2xl font-bold">&#8377;{{ oneTimeTotal() | number: '1.0-0' }}</div>
              <div class="text-xs text-gray-500 dark:text-gray-400 mt-1">Dev work, setup fees, one-off campaigns</div>
            </div>
          </div>
        </div>

        <!-- Expense log -->
        <div class="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-5 mb-10">
          <div class="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div class="text-sm font-semibold">Expense log</div>
            <div class="w-full sm:w-64">
              <app-search-input [value]="searchTerm()" (valueChange)="searchTerm.set($event)" placeholder="Search by label, category or notes"></app-search-input>
            </div>
            <button nz-button nzType="primary" (click)="openAdd()" class="!rounded-xl !bg-blue-700 hover:!bg-blue-800">
              <span nz-icon nzType="plus"></span>
              Add expense
            </button>
          </div>

          <div class="flex items-center gap-2 flex-wrap mb-4">
            <div class="inline-flex items-center gap-1.5">
              <span class="text-xs text-gray-400 dark:text-gray-500 shrink-0">Category:</span>
              <nz-select [ngModel]="categoryFilter()" (ngModelChange)="categoryFilter.set($event)" class="!w-44">
                @for (opt of categoryFilterOptions; track opt.value) {
                  <nz-option [nzLabel]="opt.label" [nzValue]="opt.value"></nz-option>
                }
              </nz-select>
            </div>
            <div class="inline-flex items-center gap-1.5">
              <span class="text-xs text-gray-400 dark:text-gray-500 shrink-0">Frequency:</span>
              <nz-select [ngModel]="frequencyFilter()" (ngModelChange)="frequencyFilter.set($event)" class="!w-36">
                @for (opt of frequencyFilterOptions; track opt.value) {
                  <nz-option [nzLabel]="opt.label" [nzValue]="opt.value"></nz-option>
                }
              </nz-select>
            </div>
            <nz-date-picker [ngModel]="dateFrom()" (ngModelChange)="dateFrom.set($event)" nzPlaceHolder="From date" nzFormat="d MMM yy" class="!w-36"></nz-date-picker>
            <nz-date-picker [ngModel]="dateTo()" (ngModelChange)="dateTo.set($event)" nzPlaceHolder="To date" nzFormat="d MMM yy" class="!w-36"></nz-date-picker>
            <button nz-button nzType="text" (click)="clearFilters()" class="!text-gray-500 dark:!text-gray-300">
              <span nz-icon nzType="close"></span>
              Clear
            </button>
          </div>

          @if (loading()) {
            <div class="py-16 text-center text-gray-500 dark:text-gray-400 text-base">Loading...</div>
          } @else {
            <div class="overflow-auto rounded-xl border border-gray-100 dark:border-gray-800">
              <nz-table
                [nzData]="filteredExpenses()"
                [nzPageSize]="10"
                [nzPageSizeOptions]="[10, 20, 50]"
                [nzShowSizeChanger]="true"
                [nzScroll]="{ y: '480px' }"
                nzSize="middle"
              >
                <thead>
                  <tr>
                    <th [nzSortFn]="sortStr('label')">Label</th>
                    <th [nzSortFn]="sortStr('category')">Category</th>
                    <th [nzSortFn]="sortStr('frequency')">Frequency</th>
                    <th [nzSortFn]="sortNum('amountInr')">Amount</th>
                    <th [nzSortFn]="sortDate('incurredAt')">Date</th>
                    <th>Notes</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (expense of filteredExpenses(); track expense.id) {
                    <tr>
                      <td>{{ expense.label }}</td>
                      <td>{{ categoryLabel(expense.category) }}</td>
                      <td><nz-tag>{{ expense.frequency }}</nz-tag></td>
                      <td>&#8377;{{ +expense.amountInr | number }}</td>
                      <td>{{ expense.incurredAt | date: 'mediumDate' }}</td>
                      <td class="max-w-[220px] truncate">{{ expense.notes || '-' }}</td>
                      <td class="whitespace-nowrap">
                        <button nz-button nzType="text" nzShape="circle" (click)="openEdit(expense)" class="!text-gray-500 dark:!text-gray-300">
                          <span nz-icon nzType="edit"></span>
                        </button>
                        <button nz-button nzType="text" nzShape="circle" nzDanger (click)="confirmDelete(expense)">
                          <span nz-icon nzType="delete"></span>
                        </button>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="7" class="text-center text-gray-400 dark:text-gray-500 py-6">No expenses match the current filters.</td></tr>
                  }
                </tbody>
              </nz-table>
            </div>
          }
        </div>
      </div>
    </div>

    <!-- Add / edit dialog -->
    <nz-modal
      [(nzVisible)]="dialogVisibleModel"
      [nzTitle]="editingId() ? 'Edit expense' : 'Add expense'"
      [nzWidth]="520"
      [nzFooter]="null"
      (nzOnCancel)="closeDialog()"
    >
      <ng-container *nzModalContent>
        <form [formGroup]="form" (ngSubmit)="save()" class="space-y-4" novalidate>
          @if (formError(); as err) {
            <nz-alert nzType="error" [nzMessage]="err" nzShowIcon></nz-alert>
          }

          <div>
            <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1" for="x-label">Label</label>
            <input nz-input id="x-label" type="text" formControlName="label" placeholder="e.g. Render - API hosting" class="!h-9 !rounded-xl" />
            @if (f.label.invalid && f.label.touched) {
              <p class="text-xs text-red-500 mt-1 mb-0">Required</p>
            }
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1" for="x-category">Category</label>
              <nz-select id="x-category" formControlName="category" class="w-full">
                @for (opt of categoryOptions; track opt.value) {
                  <nz-option [nzLabel]="opt.label" [nzValue]="opt.value"></nz-option>
                }
              </nz-select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1" for="x-frequency">Frequency</label>
              <nz-select id="x-frequency" formControlName="frequency" class="w-full">
                @for (opt of frequencyOptions; track opt.value) {
                  <nz-option [nzLabel]="opt.label" [nzValue]="opt.value"></nz-option>
                }
              </nz-select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1" for="x-amount">Amount (&#8377;)</label>
              <nz-input-number id="x-amount" formControlName="amount" [nzMin]="0" [nzStep]="1" [nzPrecision]="2" class="!w-full !rounded-xl"></nz-input-number>
              @if (f.amount.invalid && f.amount.touched) {
                <p class="text-xs text-red-500 mt-1 mb-0">Required</p>
              }
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1" for="x-date">Date</label>
              <nz-date-picker id="x-date" formControlName="incurredAt" nzFormat="MMM d, yyyy" class="w-full !rounded-xl"></nz-date-picker>
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1" for="x-notes">Notes (optional)</label>
            <input nz-input id="x-notes" type="text" formControlName="notes" [maxlength]="200" class="!h-9 !rounded-xl" />
          </div>

          <div class="flex justify-end gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
            <button nz-button type="button" nzType="default" (click)="closeDialog()" class="!rounded-xl">Cancel</button>
            <button nz-button type="submit" nzType="primary" [nzLoading]="saving()" class="!rounded-xl !bg-blue-700 hover:!bg-blue-800">Save</button>
          </div>
        </form>
      </ng-container>
    </nz-modal>
  `,
})
export class AdminPortalExpenses implements OnInit {
  private api = inject(AdminPortalApiService);
  private fb = inject(FormBuilder);
  private confirm = inject(ConfirmService);
  private router = inject(Router);

  categoryOptions = CATEGORY_OPTIONS;
  frequencyOptions = FREQUENCY_OPTIONS;

  sortStr = <T extends object>(field: keyof T) => compareString<T>(field);
  sortNum = <T extends object>(field: keyof T) => compareNumber<T>(field);
  sortDate = <T extends object>(field: keyof T) => compareDate<T>(field);

  loading = signal(true);
  errorMessage = signal<string | null>(null);
  expenses = signal<PlatformExpense[]>([]);
  searchTerm = signal('');
  categoryFilter = signal<PlatformExpenseCategory | 'ALL'>('ALL');
  frequencyFilter = signal<PlatformExpenseFrequency | 'ALL'>('ALL');
  dateFrom = signal<Date | null>(null);
  dateTo = signal<Date | null>(null);

  categoryFilterOptions = [{ label: 'All', value: 'ALL' as const }, ...CATEGORY_OPTIONS];
  frequencyFilterOptions = [{ label: 'All', value: 'ALL' as const }, ...FREQUENCY_OPTIONS];

  // Inclusive day-level range - `to` is end-of-day so picking the same
  // day for from/to still matches an expense incurred any time that day.
  private inDateRange(value: string | Date, from: Date | null, to: Date | null): boolean {
    const d = new Date(value).getTime();
    if (from && d < new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) return false;
    if (to && d > new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23, 59, 59, 999).getTime()) return false;
    return true;
  }

  filteredExpenses = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const category = this.categoryFilter();
    const frequency = this.frequencyFilter();
    const from = this.dateFrom();
    const to = this.dateTo();
    return this.expenses().filter((e) => {
      if (
        term &&
        !(
          e.label.toLowerCase().includes(term) ||
          this.categoryLabel(e.category).toLowerCase().includes(term) ||
          (e.notes ?? '').toLowerCase().includes(term)
        )
      ) {
        return false;
      }
      if (category !== 'ALL' && e.category !== category) return false;
      if (frequency !== 'ALL' && e.frequency !== frequency) return false;
      if (!this.inDateRange(e.incurredAt, from, to)) return false;
      return true;
    });
  });

  clearFilters(): void {
    this.searchTerm.set('');
    this.categoryFilter.set('ALL');
    this.frequencyFilter.set('ALL');
    this.dateFrom.set(null);
    this.dateTo.set(null);
  }

  dialogVisible = signal(false);
  editingId = signal<string | null>(null);
  saving = signal(false);
  formError = signal<string | null>(null);

  // nz-modal's [(nzVisible)] two-way binding needs a plain get/set pair,
  // not a WritableSignal directly.
  get dialogVisibleModel(): boolean {
    return this.dialogVisible();
  }
  set dialogVisibleModel(value: boolean) {
    this.dialogVisible.set(value);
  }

  // Quick running totals shown above the table - same monthly-
  // equivalent treatment as the backend's overview() (ANNUAL / 12),
  // so what's displayed here always matches the dashboard's numbers.
  monthlyRecurringTotal = computed(() =>
    this.expenses().reduce((sum, e) => {
      const amount = Number(e.amountInr);
      if (e.frequency === 'MONTHLY') return sum + amount;
      if (e.frequency === 'ANNUAL') return sum + amount / 12;
      return sum;
    }, 0),
  );

  oneTimeTotal = computed(() =>
    this.expenses()
      .filter((e) => e.frequency === 'ONE_TIME')
      .reduce((sum, e) => sum + Number(e.amountInr), 0),
  );

  form = this.fb.group({
    category: ['HOSTING' as PlatformExpenseCategory, [Validators.required]],
    label: ['', [Validators.required, Validators.minLength(2)]],
    amount: [0, [Validators.required, Validators.min(0.01)]],
    frequency: ['MONTHLY' as PlatformExpenseFrequency, [Validators.required]],
    incurredAt: [new Date(), [Validators.required]],
    notes: [''],
  });

  get f() {
    return this.form.controls;
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.api.listExpenses().subscribe({
      next: (data) => {
        this.loading.set(false);
        this.expenses.set(data);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Failed to load expenses.');
      },
    });
  }

  openAdd(): void {
    this.editingId.set(null);
    this.formError.set(null);
    this.form.reset({
      category: 'HOSTING',
      label: '',
      amount: 0,
      frequency: 'MONTHLY',
      incurredAt: new Date(),
      notes: '',
    });
    this.dialogVisible.set(true);
  }

  openEdit(expense: PlatformExpense): void {
    this.editingId.set(expense.id);
    this.formError.set(null);
    this.form.reset({
      category: expense.category,
      label: expense.label,
      amount: Number(expense.amountInr),
      frequency: expense.frequency,
      incurredAt: new Date(expense.incurredAt),
      notes: expense.notes ?? '',
    });
    this.dialogVisible.set(true);
  }

  closeDialog(): void {
    this.dialogVisible.set(false);
  }

  save(): void {
    this.formError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const raw = this.form.getRawValue();
    const input = {
      category: raw.category!,
      label: raw.label!,
      amountInr: raw.amount!,
      frequency: raw.frequency!,
      incurredAt: raw.incurredAt!.toISOString(),
      notes: raw.notes || undefined,
    };

    const id = this.editingId();
    const request = id ? this.api.updateExpense(id, input) : this.api.createExpense(input);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogVisible.set(false);
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.formError.set(err?.error?.message ?? 'Failed to save expense.');
      },
    });
  }

  confirmDelete(expense: PlatformExpense): void {
    this.confirm
      .confirm({
        header: 'Delete expense',
        message: `Remove "${expense.label}"? This can't be undone.`,
        acceptLabel: 'Delete',
        severity: 'danger',
      })
      .then((confirmed) => {
        if (!confirmed) return;
        this.api.deleteExpense(expense.id).subscribe({
          next: () => this.load(),
          error: (err) => this.errorMessage.set(err?.error?.message ?? 'Failed to delete expense.'),
        });
      });
  }

  categoryLabel(value: string): string {
    return CATEGORY_OPTIONS.find((o) => o.value === value)?.label ?? value;
  }
}
