import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';

import { Branch } from '../../../../../core/branches/branch-api.service';
import { Plan, PlanApiService } from '../../../../../core/plans/plan-api.service';
import {
  ImportedMemberRowData,
  MemberApiService,
  MemberPayload,
} from '../../../../../core/members/member-api.service';
import { PAYMENT_MODES } from '../../../../../core/constants/payment-modes';
import { ToastService } from '../../../../../core/toast/toast.service';
import { downloadCsvTemplate, readFileAsText } from '../../../../../core/common/csv-browser.util';
import { isPlanAvailable } from '../../plans/services/plan.utils';

interface ReviewRow {
  rowNumber: number;
  data: ImportedMemberRowData;
  errors: string[];
  /** Not part of the CSV at all (see MembersService.parseImportCsv's
   * doc comment) — every row needs one picked here on the review
   * screen before it can be committed, since Plan drives price/
   * duration and there's no sensible default to guess. A row with no
   * plan picked is simply left out of the import, same as a row with
   * a validation error — no separate "select this row" checkbox, the
   * plan dropdown IS the inclusion toggle. */
  planId: string | null;
  paymentMode: string | null;
}

@Component({
  selector: 'app-member-import-modal',
  imports: [CommonModule, FormsModule, NzModalModule, NzButtonModule, NzIconModule, NzSelectModule, NzTableModule, NzTagModule],
  template: `
    <nz-modal
      [nzVisible]="visible()"
      nzTitle="Import Members from CSV"
      [nzFooter]="null"
      [nzWidth]="860"
      (nzOnCancel)="close.emit()"
    >
      <div *nzModalContent class="space-y-4 max-h-[75vh] overflow-y-auto p-1 text-xs">
        @if (step() === 'upload') {
          <div class="space-y-4">
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Target Branch *</label>
              <nz-select [(ngModel)]="selectedBranchId" (ngModelChange)="onBranchChange($event)" [nzShowSearch]="true" nzPlaceHolder="Select branch" class="w-full !h-9">
                @for (b of branches(); track b.id) {
                  <nz-option [nzLabel]="b.location" [nzValue]="b.id"></nz-option>
                }
              </nz-select>
            </div>

            <div
              class="p-6 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl text-center space-y-3 transition-colors"
              [class.cursor-pointer]="!uploading()"
              [class.hover:border-blue-400]="!uploading()"
              [class.hover:bg-blue-50/40]="!uploading()"
              [class.opacity-60]="uploading()"
              (click)="openFilePicker(fileInput)"
            >
              <span nz-icon [nzType]="uploading() ? 'loading' : 'upload'" [nzSpin]="uploading()" class="text-3xl text-gray-400"></span>
              <div>
                <p class="font-semibold text-gray-800 dark:text-gray-200 mb-0.5">
                  {{ uploading() ? 'Reading file…' : (selectedBranchId ? 'Click anywhere here to choose a CSV file' : 'Select a branch, then click here to choose a CSV file') }}
                </p>
                <p class="text-gray-400 text-[11px] mb-0">Columns: Name, Phone, Email, DateOfBirth, Gender, BloodGroup, HeightCm, GoalWeightKg, StartDate, Status, Source, PaymentMode</p>
                <p class="text-gray-400 text-[11px] mb-0">Plan is assigned per member on the next screen — it isn't part of the file.</p>
              </div>
              <input
                #fileInput
                type="file"
                accept=".csv"
                (change)="onFileSelected($event)"
                [disabled]="!selectedBranchId || uploading()"
                (click)="$event.stopPropagation()"
                class="hidden"
              />
            </div>

            <div class="flex items-center justify-between pt-2">
              <button nz-button nzType="text" (click)="downloadTemplate()" class="text-xs font-semibold flex items-center gap-1.5 text-blue-600">
                <span nz-icon nzType="download"></span> Download Sample Template
              </button>
              <button nz-button nzType="default" (click)="close.emit()" class="!rounded-xl">Cancel</button>
            </div>
          </div>
        }

        @if (step() === 'review') {
          <div class="space-y-3">
            <div class="flex items-center justify-between text-xs">
              <span class="text-gray-600 dark:text-gray-300 font-semibold">
                Found {{ rows().length }} rows ({{ submittableRows().length }} ready to import)
              </span>
              <button
                nz-button nzType="primary" (click)="commit()" [nzLoading]="committing()"
                [disabled]="submittableRows().length === 0" class="!rounded-xl text-xs font-semibold !bg-blue-600"
              >
                Import {{ submittableRows().length }} Members
              </button>
            </div>

            @if (plans().length === 0) {
              <p class="text-amber-600 dark:text-amber-400">
                This branch has no plans yet — create one first (Plans screen) before importing members.
              </p>
            }

            <nz-table #table [nzData]="rows()" [nzShowPagination]="false" [nzFrontPagination]="false" class="w-full">
              <thead>
                <tr class="text-xs uppercase text-gray-500 font-semibold bg-gray-50 dark:bg-gray-800/40">
                  <th class="py-2 px-3">Row</th>
                  <th class="py-2 px-3">Name</th>
                  <th class="py-2 px-3">Phone</th>
                  <th class="py-2 px-3">Plan *</th>
                  <th class="py-2 px-3">Payment Mode</th>
                  <th class="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody class="text-xs">
                @for (r of rows(); track r.rowNumber) {
                  <tr>
                    <td class="py-2 px-3">#{{ r.rowNumber }}</td>
                    <td class="py-2 px-3 font-semibold">{{ r.data.name }}</td>
                    <td class="py-2 px-3 text-gray-500">{{ r.data.phone }}</td>
                    <td class="py-2 px-3">
                      @if (r.errors.length === 0) {
                        <nz-select [ngModel]="r.planId" (ngModelChange)="setPlan(r, $event)" nzPlaceHolder="Select plan" class="w-full !h-8" nzSize="small">
                          @for (p of plans(); track p.id) {
                            <nz-option [nzLabel]="p.name + ' (' + currencySymbol() + p.price + ')'" [nzValue]="p.id"></nz-option>
                          }
                        </nz-select>
                      } @else {
                        <span class="text-gray-300">—</span>
                      }
                    </td>
                    <td class="py-2 px-3">
                      @if (r.errors.length === 0) {
                        <nz-select [ngModel]="r.paymentMode" (ngModelChange)="setPaymentMode(r, $event)" nzPlaceHolder="(optional)" class="w-full !h-8" nzAllowClear nzSize="small">
                          @for (m of paymentModes; track m.value) {
                            <nz-option [nzLabel]="m.label" [nzValue]="m.value"></nz-option>
                          }
                        </nz-select>
                      } @else {
                        <span class="text-gray-300">—</span>
                      }
                    </td>
                    <td class="py-2 px-3">
                      @if (r.errors.length > 0) {
                        <nz-tag nzColor="error">{{ r.errors.join(', ') }}</nz-tag>
                      } @else if (!r.planId) {
                        <nz-tag nzColor="warning">Pick a plan</nz-tag>
                      } @else {
                        <nz-tag nzColor="success">Ready</nz-tag>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </nz-table>
          </div>
        }

        @if (step() === 'result') {
          <div class="space-y-4 text-center py-4">
            <div class="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto text-2xl font-bold">✓</div>
            <h3 class="text-sm font-bold text-gray-900 dark:text-white">Import Complete</h3>
            <p class="text-gray-500">
              {{ resultSummary() }}
            </p>
            <button nz-button nzType="primary" (click)="close.emit()" class="!rounded-xl !bg-blue-600 font-semibold">Done</button>
          </div>
        }
      </div>
    </nz-modal>
  `,
})
export class MemberImportModalComponent {
  private api = inject(MemberApiService);
  private planApi = inject(PlanApiService);
  private toast = inject(ToastService);

  readonly visible = input.required<boolean>();
  readonly branches = input.required<Branch[]>();

  readonly close = output<void>();
  readonly imported = output<void>();

  readonly paymentModes = PAYMENT_MODES;

  readonly step = signal<'upload' | 'review' | 'result'>('upload');
  selectedBranchId: string | null = null;
  readonly uploading = signal(false);
  readonly committing = signal(false);
  readonly rows = signal<ReviewRow[]>([]);
  readonly plans = signal<Plan[]>([]);
  readonly resultSummary = signal('Successfully imported members into the roster.');

  readonly submittableRows = computed(() => this.rows().filter(r => r.errors.length === 0 && r.planId));

  readonly currencySymbol = computed(() => {
    const branch = this.branches().find(b => b.id === this.selectedBranchId);
    return branch?.currency ? branch.currency + ' ' : '';
  });

  /** Same reasoning as EmployeeImportModalComponent.openFilePicker —
   * makes the whole dashed drop-zone clickable, not just the hidden
   * native input. */
  openFilePicker(fileInput: HTMLInputElement): void {
    if (this.uploading()) return;
    if (!this.selectedBranchId) {
      this.toast.error('Select a branch first.');
      return;
    }
    fileInput.click();
  }

  onBranchChange(branchId: string): void {
    this.planApi.list(branchId).subscribe({
      next: (plans) => this.plans.set(plans.filter(isPlanAvailable)),
      error: () => this.plans.set([]),
    });
  }

  /** Reassigns the whole rows array (rather than mutating a row object
   * in place) so the `rows` signal actually changes identity — without
   * this, submittableRows (a computed() derived from rows()) never
   * re-evaluates, even though the per-row <nz-select> itself updates
   * visually via plain template re-render. That mismatch was the bug:
   * rows showed "Ready" but the commit button/count stayed stuck at 0. */
  setPlan(row: ReviewRow, planId: string | null): void {
    this.rows.update(list => list.map(r => r.rowNumber === row.rowNumber ? { ...r, planId } : r));
  }

  setPaymentMode(row: ReviewRow, paymentMode: string | null): void {
    this.rows.update(list => list.map(r => r.rowNumber === row.rowNumber ? { ...r, paymentMode } : r));
  }

  downloadTemplate(): void {
    downloadCsvTemplate(
      'fitnexus-members-template.csv',
      ['Name', 'Phone', 'Email', 'DateOfBirth', 'Gender', 'BloodGroup', 'HeightCm', 'GoalWeightKg', 'StartDate', 'Status', 'Source', 'PaymentMode'],
      [['Jane Doe', '9876543210', 'jane@example.com', '1995-04-12', 'FEMALE', 'O+', '165', '60', '2026-09-01', 'ACTIVE', 'Walk-in', 'Cash']],
    );
  }

  async onFileSelected(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.selectedBranchId) return;
    this.uploading.set(true);
    try {
      const csv = await readFileAsText(file);
      this.api.parseImportCsv(this.selectedBranchId, csv).subscribe({
        next: res => {
          this.uploading.set(false);
          const parsed: ReviewRow[] = res.rows.map(r => ({
            rowNumber: r.rowNumber,
            data: r.data,
            errors: r.errors,
            planId: null,
            paymentMode: r.data.paymentMode && this.paymentModes.some(m => m.value === r.data.paymentMode) ? r.data.paymentMode : null,
          }));
          this.rows.set(parsed);
          this.step.set('review');
        },
        error: () => { this.uploading.set(false); this.toast.error('Could not parse CSV file.'); },
      });
    } catch {
      this.uploading.set(false);
      this.toast.error('Could not read that file.');
    }
  }

  commit(): void {
    const branchId = this.selectedBranchId;
    const toImport = this.submittableRows();
    if (!branchId || toImport.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const payload: MemberPayload[] = toImport.map(r => ({
      branchId,
      name: r.data.name,
      phone: r.data.phone,
      email: r.data.email,
      planId: r.planId!,
      paymentMode: r.paymentMode ?? undefined,
      startDate: r.data.startDate || today,
      status: (r.data.status as MemberPayload['status']) || undefined,
      source: r.data.source,
      dateOfBirth: r.data.dateOfBirth,
      gender: r.data.gender as MemberPayload['gender'],
      bloodGroup: r.data.bloodGroup,
      heightCm: r.data.heightCm,
      goalWeightKg: r.data.goalWeightKg,
    }));
    this.committing.set(true);
    this.api.commitImport(payload).subscribe({
      next: (res) => {
        this.committing.set(false);
        const succeeded = res.results.filter(r => r.success).length;
        const failed = res.results.length - succeeded;
        this.resultSummary.set(
          failed > 0
            ? `Imported ${succeeded} of ${res.results.length} members — ${failed} failed (see server logs for details).`
            : `Successfully imported ${succeeded} member${succeeded === 1 ? '' : 's'} into the roster.`,
        );
        this.step.set('result');
        this.imported.emit();
      },
      error: () => { this.committing.set(false); this.toast.error('Import failed.'); },
    });
  }
}
