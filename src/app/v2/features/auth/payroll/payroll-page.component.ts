import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

import { BranchStore } from '../../../../core/branches/branch-store.service';
import { PayrollApiService, Payslip } from '../../../../core/payroll/payroll-api.service';
import { ToastService } from '../../../../core/toast/toast.service';
import { downloadBlob } from '../../../../core/common/csv-browser.util';
import { monthLabel, monthOptions, yearOptions } from '../my-workspace/services/my-workspace.utils';

/**
 * Owner-only payroll run: pick a month (+ optional branch), click
 * Generate, and every active employee in scope gets a payslip computed
 * from their salary structure + that month's attendance-derived LOP —
 * see PayrollService.generateForMonth on the backend. Re-running the
 * same month overwrites the previous result rather than duplicating it
 * (upsert on employeeId+year+month there), so Generate is always safe
 * to click again after a correction to someone's salary structure.
 *
 * Salary structure itself (basic pay + earning/deduction % components)
 * is configured on the Employees screen, not here — this screen only
 * runs the month-end calculation and lets the Owner review/download
 * the resulting payslips.
 */
@Component({
  selector: 'app-v2-payroll-page',
  imports: [CommonModule, FormsModule, NzAlertModule, NzButtonModule, NzIconModule, NzSelectModule, NzTableModule, NzTooltipModule],
  templateUrl: './payroll-page.component.html',
  host: { class: 'flex flex-col flex-1 min-h-0 min-w-0 w-full max-w-full' },
})
export class V2PayrollPageComponent implements OnInit {
  private payrollApi = inject(PayrollApiService);
  private toast = inject(ToastService);
  private branchStore = inject(BranchStore);

  private today = new Date();
  selectedYear = signal(this.today.getFullYear());
  selectedMonth = signal(this.today.getMonth() + 1);
  selectedBranchId = signal<string | null>(null);

  branches = this.branchStore.branches;
  monthOptions = monthOptions('en');
  yearOptions = computed(() => yearOptions(this.today.getFullYear()));

  generating = signal(false);
  generateError = signal<string | null>(null);
  generateSummary = signal<string | null>(null);

  loading = signal(false);
  payslips = signal<Payslip[]>([]);

  downloadingPayslipId = signal<string | null>(null);

  ngOnInit(): void {
    this.branchStore.ensureLoaded();
    this.loadPayslips();
  }

  periodLabel(): string {
    return monthLabel(this.selectedYear(), this.selectedMonth(), 'en');
  }

  onPeriodChange(): void {
    this.loadPayslips();
  }

  loadPayslips(): void {
    this.loading.set(true);
    this.payrollApi.list(this.selectedYear(), this.selectedMonth(), this.selectedBranchId() ?? undefined).subscribe({
      next: (rows) => {
        this.loading.set(false);
        this.payslips.set(rows);
      },
      error: () => this.loading.set(false),
    });
  }

  generate(): void {
    this.generating.set(true);
    this.generateError.set(null);
    this.generateSummary.set(null);
    this.payrollApi
      .generate({
        year: this.selectedYear(),
        month: this.selectedMonth(),
        branchId: this.selectedBranchId() ?? undefined,
      })
      .subscribe({
        next: (result) => {
          this.generating.set(false);
          this.generateSummary.set(`Payroll generated for ${result.generated} employee${result.generated === 1 ? '' : 's'}.`);
          this.loadPayslips();
        },
        error: (err) => {
          this.generating.set(false);
          const message = err?.error?.message ?? 'Could not generate payroll.';
          this.generateError.set(Array.isArray(message) ? message.join(' ') : message);
        },
      });
  }

  trackPayslip(_index: number, payslip: Payslip): string {
    return payslip.id;
  }

  /** The My Workspace Payslips tab hides LOP entirely when there's
   * nothing lost — same '0'/'0.00' string check, kept consistent so
   * admin and employee read the same rule the same way. */
  hasLop(payslip: Payslip): boolean {
    return payslip.lopDays !== '0' && payslip.lopDays !== '0.00';
  }

  downloadPayslip(payslip: Payslip): void {
    this.downloadingPayslipId.set(payslip.id);
    this.payrollApi.pdf(payslip.id).subscribe({
      next: (blob) => {
        this.downloadingPayslipId.set(null);
        downloadBlob(blob, `Payslip-${(payslip.employee?.name ?? 'employee').replace(/\s+/g, '-')}-${payslip.year}-${String(payslip.month).padStart(2, '0')}.pdf`);
      },
      error: () => {
        this.downloadingPayslipId.set(null);
        this.toast.error('Could not download payslip.');
      },
    });
  }
}
