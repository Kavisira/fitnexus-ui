import { Component, input, output } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTagModule } from 'ng-zorro-antd/tag';

import { SubscriptionEvent } from '../../../../../core/billing/billing-api.service';
import { billingCycleLabel, historyDate, historyOutcomeColor } from '../services/billing.utils';

@Component({
  selector: 'app-billing-history-modal',
  imports: [NzIconModule, NzModalModule, NzSkeletonModule, NzTagModule],
  template: `
    <nz-modal
      [nzVisible]="true"
      [nzTitle]="''"
      [nzFooter]="null"
      [nzWidth]="720"
      [nzClassName]="'billing-history-modal'"
      [nzBodyStyle]="{ 'max-height': 'calc(100vh - 48px)', 'overflow-y': 'auto', padding: '0' }"
      (nzOnCancel)="close.emit()"
    >
      <ng-container *nzModalContent>
        <!-- Header -->
        <div class="flex items-center gap-3 px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-900/30 shrink-0 leading-none">
            <span nz-icon nzType="field-time" class="!text-base !leading-none text-blue-600 dark:text-blue-300"></span>
          </span>
          <div class="flex flex-col justify-center">
            <h2 class="text-base font-bold m-0 leading-tight text-gray-900 dark:text-white">Billing history</h2>
            <p class="text-xs m-0 leading-tight text-gray-500 dark:text-gray-400">Invoices and subscription activity</p>
          </div>
        </div>

        <div class="px-6 py-4">
          @if (loading()) {
            <nz-skeleton [nzActive]="true" [nzParagraph]="{ rows: 5 }"></nz-skeleton>
          } @else if (!history().length) {
            <div class="flex flex-col items-center gap-2 py-10 text-gray-400 dark:text-gray-500">
              <span nz-icon nzType="field-time" class="!text-2xl"></span>
              <p class="text-sm m-0">No billing activity yet — this fills in once you upgrade or a payment is processed.</p>
            </div>
          } @else {
            <div class="rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
              <table class="w-full text-sm">
                <thead class="bg-gray-50 dark:bg-gray-800/60">
                  <tr class="text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    <th class="px-3 py-2">Date</th>
                    <th class="px-3 py-2">Event</th>
                    <th class="px-3 py-2">Plan</th>
                    <th class="px-3 py-2 text-right">Amount</th>
                    <th class="px-3 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                  @for (row of history(); track row.id) {
                    <tr>
                      <td class="px-3 py-2 whitespace-nowrap text-gray-600 dark:text-gray-300">{{ historyDateOf(row.createdAt) }}</td>
                      <td class="px-3 py-2 text-gray-900 dark:text-white">{{ row.description ?? row.eventType }}</td>
                      <td class="px-3 py-2 text-gray-600 dark:text-gray-300">
                        {{ row.tier ?? '—' }}{{ row.billingCycle ? ' · ' + billingCycleLabelOf(row.billingCycle) : '' }}
                      </td>
                      <td class="px-3 py-2 text-right tabular-nums text-gray-900 dark:text-white">{{ row.amountInr ? '₹' + row.amountInr : '—' }}</td>
                      <td class="px-3 py-2 text-right">
                        <nz-tag [nzColor]="historyOutcomeColorOf(row.outcome)" class="!m-0">{{ row.outcome }}</nz-tag>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      </ng-container>
    </nz-modal>
  `,
})
export class BillingHistoryModalComponent {
  readonly history = input.required<SubscriptionEvent[]>();
  readonly loading = input<boolean>(false);

  readonly close = output<void>();

  readonly historyDateOf = historyDate;
  readonly historyOutcomeColorOf = historyOutcomeColor;
  readonly billingCycleLabelOf = billingCycleLabel;
}
