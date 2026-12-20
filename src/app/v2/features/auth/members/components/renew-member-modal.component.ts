import { Component, effect, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzFormModule } from 'ng-zorro-antd/form';

import { MemberCard } from '../models/member-card.model';
import { MemberApiService } from '../../../../../core/members/member-api.service';
import { PlanApiService, Plan } from '../../../../../core/plans/plan-api.service';
import { OfferApiService, Offer } from '../../../../../core/offers/offer-api.service';
import { ToastService } from '../../../../../core/toast/toast.service';
import { PAYMENT_MODES } from '../../../../../core/constants/payment-modes';

/** A dedicated renewal dialog — kept separate from the Edit Member
 * wizard on purpose, see MembersService.renew's backend doc comment
 * for why editing alone was never a clean way to extend a member.
 * Defaults to the member's current plan/offer so the common case
 * ("renew the same thing") is a single confirm, while still letting
 * staff switch the member onto a different plan at renewal time. */
@Component({
  selector: 'app-renew-member-modal',
  imports: [CommonModule, FormsModule, NzModalModule, NzButtonModule, NzSelectModule, NzInputNumberModule, NzFormModule],
  template: `
    @if (card(); as c) {
      <nz-modal
        [nzVisible]="true"
        nzTitle="Renew Membership"
        [nzOkLoading]="submitting()"
        nzOkText="Confirm Renewal"
        (nzOnOk)="submit(c)"
        (nzOnCancel)="close.emit()"
      >
        <div *nzModalContent class="space-y-4">
          <p class="text-sm text-gray-500 dark:text-gray-400 m-0">
            Renewing <strong class="text-gray-900 dark:text-white">{{ c.member.name }}</strong> — current plan ends
            {{ c.member.endDate | date:'mediumDate' }}.
          </p>

          <div nz-form-item>
            <label class="block text-xs font-semibold text-gray-500 mb-1">Plan</label>
            <nz-select [(ngModel)]="planId" (ngModelChange)="onPlanChange($event)" nzPlaceHolder="Select plan" class="w-full">
              @for (p of plans(); track p.id) {
                <nz-option [nzValue]="p.id" [nzLabel]="p.name + ' — ' + (p.price | number) + ' (' + p.duration + ')'"></nz-option>
              }
            </nz-select>
          </div>

          <div nz-form-item>
            <label class="block text-xs font-semibold text-gray-500 mb-1">Offer (optional)</label>
            <nz-select [(ngModel)]="offerId" nzAllowClear nzPlaceHolder="No offer" class="w-full">
              @for (o of offers(); track o.id) {
                <nz-option [nzValue]="o.id" [nzLabel]="o.name"></nz-option>
              }
            </nz-select>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div nz-form-item>
              <label class="block text-xs font-semibold text-gray-500 mb-1">Amount Paid Now</label>
              <nz-input-number [(ngModel)]="amountPaid" [nzMin]="0" class="w-full"></nz-input-number>
            </div>
            <div nz-form-item>
              <label class="block text-xs font-semibold text-gray-500 mb-1">Payment Mode</label>
              <nz-select [(ngModel)]="paymentMode" class="w-full">
                @for (m of paymentModes; track m.value) {
                  <nz-option [nzValue]="m.value" [nzLabel]="m.label"></nz-option>
                }
              </nz-select>
            </div>
          </div>
        </div>
      </nz-modal>
    }
  `,
})
export class RenewMemberModalComponent {
  private memberApi = inject(MemberApiService);
  private planApi = inject(PlanApiService);
  private offerApi = inject(OfferApiService);
  private toast = inject(ToastService);

  readonly card = input<MemberCard | null>(null);
  readonly close = output<void>();
  readonly renewed = output<void>();

  readonly plans = signal<Plan[]>([]);
  readonly offers = signal<Offer[]>([]);
  readonly submitting = signal(false);

  planId = '';
  offerId: string | null = null;
  amountPaid = 0;
  paymentMode = 'Cash';
  readonly paymentModes = PAYMENT_MODES;

  constructor() {
    effect(() => {
      const c = this.card();
      if (!c) return;
      this.planId = c.member.planId ?? '';
      this.offerId = c.member.offerId ?? null;
      this.paymentMode = 'Cash';
      this.amountPaid = 0;
      this.planApi.list(c.member.branchId).subscribe((plans) => {
        this.plans.set(plans);
        const selected = plans.find((p) => p.id === this.planId);
        if (selected) this.amountPaid = Number(selected.price);
      });
      this.offerApi.list().subscribe((offers) => this.offers.set(offers));
    });
  }

  onPlanChange(planId: string): void {
    const selected = this.plans().find((p) => p.id === planId);
    if (selected) this.amountPaid = Number(selected.price);
  }

  submit(card: MemberCard): void {
    this.submitting.set(true);
    this.memberApi
      .renew(card.member.id, {
        planId: this.planId,
        offerId: this.offerId ?? undefined,
        amountPaid: this.amountPaid,
        paymentMode: this.paymentMode,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.toast.success('Membership renewed.');
          this.renewed.emit();
        },
        error: (err) => {
          this.submitting.set(false);
          this.toast.error(err?.error?.message ?? 'Failed to renew membership.');
        },
      });
  }
}
