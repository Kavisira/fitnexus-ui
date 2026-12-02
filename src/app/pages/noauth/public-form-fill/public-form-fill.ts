import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzRateModule } from 'ng-zorro-antd/rate';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';

import { PublicForm, PublicFormAnswerInput, PublicFormApiService, PublicFormField } from '../../../core/forms/public-form-api.service';

/** Public, unauthenticated form-fill page — the token in the URL is
 * the entire access control (see backend's PublicFormsController).
 * Not inside Layout/authGuard, same tier as /login. */
@Component({
  selector: 'app-public-form-fill',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NzButtonModule,
    NzInputModule,
    NzInputNumberModule,
    NzRateModule,
    NzRadioModule,
    NzCheckboxModule,
    NzDatePickerModule,
    NzAlertModule,
    NzSpinModule,
  ],
  template: `
    <div class="h-screen w-full overflow-y-auto flex items-start justify-center px-4 py-8 bg-gray-50 dark:bg-gray-900">
      @if (loading()) {
        <div class="w-full min-h-[60vh] flex items-center justify-center">
          <nz-spin nzSize="large"></nz-spin>
        </div>
      } @else if (errorMessage() && !form()) {
        <div class="w-full min-h-[60vh] flex items-center justify-center">
          <div class="w-full max-w-[560px]">
            <nz-alert nzType="error" [nzMessage]="errorMessage()" nzShowIcon class="rounded-xl"></nz-alert>
          </div>
        </div>
      } @else if (submitted()) {
        <div class="w-full min-h-[60vh] flex items-center justify-center">
          <div
            class="w-full max-w-[560px] rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-8 text-center"
          >
            <h2 class="text-xl font-bold m-0 mb-2 text-gray-900 dark:text-gray-100">Thank you!</h2>
            <p class="text-sm text-gray-500 dark:text-gray-400 m-0">Your response has been recorded.</p>
          </div>
        </div>
      } @else if (form()) {
        <div
          class="w-full max-w-[560px] rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-6 sm:p-8"
        >
          <h2 class="text-xl font-bold m-0 mb-1 text-gray-900 dark:text-gray-100">{{ form()!.templateName }}</h2>
          @if (form()!.description) {
            <p class="text-sm text-gray-500 dark:text-gray-400 mt-0 mb-4">{{ form()!.description }}</p>
          }

          @if (errorMessage()) {
            <nz-alert nzType="error" [nzMessage]="errorMessage()" nzShowIcon class="rounded-xl w-full mb-4"></nz-alert>
          }

          @for (field of form()!.fields; track field.id) {
            <div class="mb-5">
              <label class="block font-semibold mb-1.5 text-gray-800 dark:text-gray-200">
                {{ field.label }}
                @if (field.required) {
                  <span class="text-red-500 ml-0.5">*</span>
                }
              </label>

              @switch (field.type) {
                @case ('SHORT_TEXT') {
                  <input nz-input class="!w-full" [(ngModel)]="answers[field.id].text" />
                }
                @case ('LONG_TEXT') {
                  <textarea nz-input class="!w-full" rows="4" [(ngModel)]="answers[field.id].text"></textarea>
                }
                @case ('RATING') {
                  <nz-rate [(ngModel)]="answers[field.id].number"></nz-rate>
                }
                @case ('NUMBER') {
                  <nz-input-number class="!w-full" [(ngModel)]="answers[field.id].number"></nz-input-number>
                }
                @case ('DATE') {
                  <nz-date-picker class="!w-full" [(ngModel)]="answers[field.id].date"></nz-date-picker>
                }
                @case ('YES_NO') {
                  <div class="flex gap-6 mt-1">
                    <label nz-radio [name]="field.id" [nzValue]="true" [(ngModel)]="answers[field.id].boolean">Yes</label>
                    <label nz-radio [name]="field.id" [nzValue]="false" [(ngModel)]="answers[field.id].boolean">No</label>
                  </div>
                }
                @case ('SINGLE_CHOICE') {
                  <div class="flex flex-col gap-2 mt-1">
                    @for (option of field.options; track option) {
                      <label nz-radio [name]="field.id" [nzValue]="option" [(ngModel)]="answers[field.id].choices![0]">{{ option }}</label>
                    }
                  </div>
                }
                @case ('MULTI_CHOICE') {
                  <div class="flex flex-col gap-2 mt-1">
                    @for (option of field.options; track option) {
                      <label
                        nz-checkbox
                        [ngModel]="isMultiChoiceSelected(field.id, option)"
                         (ngModelChange)="toggleMultiChoice(field.id, option)"
                        >{{ option }}</label
                      >
                    }
                  </div>
                }
              }
            </div>
          }

          <button nz-button nzType="primary" nzBlock [nzLoading]="submitting()" (click)="submit()" class="!mt-1">Submit</button>
        </div>
      }
    </div>
  `,
})
export class PublicFormFill implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(PublicFormApiService);

  loading = signal(true);
  submitting = signal(false);
  submitted = signal(false);
  errorMessage = signal<string | null>(null);
  form = signal<PublicForm | null>(null);

  // One mutable answer object per field, keyed by fieldId — simplest
  // way to two-way-bind a dynamic, unknown-at-compile-time field list
  // without a reactive FormGroup built field-by-field.
  answers: Record<string, { text?: string; number?: number; boolean?: boolean; choices?: string[]; date?: Date }> = {};

  private token = '';

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    if (!this.token) {
      this.errorMessage.set('This link is invalid.');
      this.loading.set(false);
      return;
    }
    this.api.getForm(this.token).subscribe({
      next: (form) => {
        this.loading.set(false);
        this.form.set(form);
        for (const field of form.fields) {
          this.answers[field.id] = field.type === 'SINGLE_CHOICE' || field.type === 'MULTI_CHOICE' ? { choices: [] } : {};
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'This link is invalid or has already been used.');
      },
    });
  }

  toggleMultiChoice(fieldId: string, option: string): void {
    const current = this.answers[fieldId].choices ?? [];
    this.answers[fieldId].choices = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
  }

  isMultiChoiceSelected(fieldId: string, option: string): boolean {
    return (this.answers[fieldId].choices ?? []).includes(option);
  }

  submit(): void {
    const form = this.form();
    if (!form) return;

    for (const field of form.fields) {
      if (!field.required) continue;
      const a = this.answers[field.id];
      const empty =
        (field.type === 'SHORT_TEXT' || field.type === 'LONG_TEXT') && !a.text?.trim()
          ? true
          : (field.type === 'RATING' || field.type === 'NUMBER') && a.number === undefined
            ? true
            : field.type === 'YES_NO' && a.boolean === undefined
              ? true
              : field.type === 'SINGLE_CHOICE' && !a.choices?.length
                ? true
                : field.type === 'MULTI_CHOICE' && !a.choices?.length
                  ? true
                  : field.type === 'DATE' && !a.date
                    ? true
                    : false;
      if (empty) {
        this.errorMessage.set(`"${field.label}" is required.`);
        return;
      }
    }

    const payload: PublicFormAnswerInput[] = form.fields.map((field) => {
      const a = this.answers[field.id];
      return {
        formFieldId: field.id,
        textValue: field.type === 'DATE' && a.date ? a.date.toISOString() : a.text,
        numberValue: a.number,
        booleanValue: a.boolean,
        choiceValues: a.choices,
      };
    });

    this.errorMessage.set(null);
    this.submitting.set(true);
    this.api.submit(this.token, payload).subscribe({
      next: () => {
        this.submitting.set(false);
        this.submitted.set(true);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Could not submit — please try again.');
      },
    });
  }

  fieldTrackBy(_: number, field: PublicFormField): string {
    return field.id;
  }
}
