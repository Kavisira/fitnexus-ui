import { Component, computed, input, model, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { LeadStatus } from '../../../../../core/leads/lead-api.service';
import { SearchInputComponent } from '../../../../shared/components/search-input/search-input.component';
import { FilterDropdownComponent, FilterOption } from '../../../../shared/components/filter-dropdown/filter-dropdown.component';
import { STATUS_OPTIONS } from '../services/lead.utils';

@Component({
  selector: 'app-lead-filter-bar',
  imports: [
    CommonModule,
    SearchInputComponent,
    NzButtonModule,
    NzIconModule,
    FilterDropdownComponent,
  ],
  template: `
    <div class="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-xs space-y-3.5">
      <!-- First Row: Search Box on Left, Add Lead on Right -->
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        <!-- Search Field -->
        <div class="sm:col-span-7 min-w-0">
          <app-search-input placeholder="Search leads..." [(value)]="search"></app-search-input>
        </div>

        <!-- Add Lead Button -->
        <div class="sm:col-span-5 flex items-center justify-start sm:justify-end gap-2 flex-wrap min-w-0">
          @if (canWrite()) {
            <button
              nz-button
              nzType="primary"
              (click)="addLead.emit()"
              class="!h-9 !rounded-xl !px-4 !inline-flex !items-center gap-1.5 text-xs font-semibold !bg-blue-700 hover:!bg-blue-800 shadow-xs shrink-0"
            >
              <span nz-icon nzType="plus"></span>
              <span>Add Lead</span>
            </button>
          }
        </div>
      </div>

      <!-- Second Row: Searchable Filters -->
      <div class="flex items-center gap-2.5 flex-wrap pt-3 border-t border-gray-100 dark:border-gray-800/60">
        <span class="text-xs font-semibold text-gray-500 dark:text-gray-400 flex items-center gap-1.5 shrink-0 mr-1">
          <span nz-icon nzType="filter"></span> Filters:
        </span>

        <!-- Status Searchable Multi-select Filter -->
        <app-filter-dropdown
          label="Status"
          placeholder="All statuses"
          searchPlaceholder="Search statuses..."
          [options]="statusOptions"
          [selectedValues]="selectedStatusStrings()"
          (selectedValuesChange)="onStatusChange($event)"
        ></app-filter-dropdown>

        <!-- Reset Action Button -->
        @if (hasFilters()) {
          <button
            nz-button
            nzType="text"
            nzDanger
            (click)="clearFilters.emit()"
            class="text-xs font-semibold !h-9 !inline-flex !items-center gap-1.5 shrink-0 hover:!bg-red-50 dark:hover:!bg-red-950/20 !rounded-lg"
          >
            <span nz-icon nzType="close-circle"></span>
            <span>Reset</span>
          </button>
        }
      </div>
    </div>
  `,
  host: { class: 'block w-full' },
})
export class LeadFilterBarComponent {
  readonly canWrite = input<boolean>(true);
  readonly hasFilters = input<boolean>(false);

  readonly search = model<string>('');
  readonly selectedStatuses = model<LeadStatus[]>([]);

  readonly clearFilters = output<void>();
  readonly addLead = output<void>();

  readonly statusOptions: FilterOption[] = STATUS_OPTIONS.map((s) => ({ label: s.label, value: s.value }));

  readonly selectedStatusStrings = computed(() => this.selectedStatuses() as string[]);

  onStatusChange(vals: string[]): void {
    this.selectedStatuses.set(vals as LeadStatus[]);
  }
}
