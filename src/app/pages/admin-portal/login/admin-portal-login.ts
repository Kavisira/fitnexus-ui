import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { ThemeToggleComponent } from '../../../v2/shared/components/theme-toggle/theme-toggle.component';
import { AdminPortalApiService } from '../../../core/admin-portal/admin-portal-api.service';

@Component({
  selector: 'app-admin-portal-login',
  standalone: true,
  imports: [ReactiveFormsModule, NzButtonModule, NzInputModule, NzAlertModule, NzIconModule, ThemeToggleComponent],
  template: `
    <div
      class="min-h-screen w-full flex items-center justify-center p-4 relative"
      style="background: radial-gradient(circle at 80% 15%, rgba(79, 110, 242, 0.18) 0%, rgba(79, 110, 242, 0) 45%);"
    >
      <div class="fixed top-4 right-4 z-50">
        <app-theme-toggle></app-theme-toggle>
      </div>

      <div class="relative z-10 w-full max-w-[420px] bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-8 sm:p-9">
        <div class="text-center mb-6">
          <div class="w-14 h-14 rounded-2xl bg-blue-700 text-white flex items-center justify-center text-2xl mx-auto mb-4">
            ⚡
          </div>
          <h1 class="text-xl font-bold tracking-tight text-gray-900 dark:text-white m-0">
            FitNexus Platform
          </h1>
          <p class="text-sm text-gray-500 dark:text-gray-400 mt-1 mb-0">
            Operator sign-in — not for gym owners or staff.
          </p>
        </div>

        <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4" novalidate>
          @if (errorMessage(); as msg) {
            <nz-alert nzType="error" [nzMessage]="msg" nzShowIcon class="rounded-xl"></nz-alert>
          }

          <div>
            <label for="email" class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
              Email
            </label>
            <nz-input-wrapper class="w-full">
              <span nzInputPrefix nz-icon nzType="mail" class="text-gray-400 text-base mr-1.5"></span>
              <input
                nz-input
                id="email"
                type="email"
                formControlName="email"
                placeholder="Enter your email"
                autocomplete="username"
                class="w-full !py-2.5 !rounded-lg"
              />
            </nz-input-wrapper>
            @if (email.invalid && email.touched) {
              <p class="text-xs text-red-500 mt-1 mb-0">A valid email is required.</p>
            }
          </div>

          <div>
            <label for="password" class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
              Password
            </label>
            <nz-input-password class="w-full">
              <span nzInputPrefix nz-icon nzType="lock" class="text-gray-400 text-base mr-1.5"></span>
              <input
                nz-input
                id="password"
                type="password"
                formControlName="password"
                placeholder="Password"
                autocomplete="current-password"
                class="w-full !py-2.5 !rounded-lg"
              />
            </nz-input-password>
            @if (password.invalid && password.touched) {
              <p class="text-xs text-red-500 mt-1 mb-0">Password must be at least 6 characters.</p>
            }
          </div>

          <button
            nz-button
            nzType="primary"
            nzSize="large"
            nzBlock
            type="submit"
            [nzLoading]="submitting()"
            class="!h-11 !rounded-xl !font-semibold !mt-2 shadow-sm !bg-blue-700 hover:!bg-blue-800"
          >
            Sign in
          </button>
        </form>
      </div>
    </div>
  `,
})
export class AdminPortalLogin {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private api = inject(AdminPortalApiService);

  submitting = signal(false);
  errorMessage = signal<string | null>(null);

  form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  get email() {
    return this.form.controls.email;
  }

  get password() {
    return this.form.controls.password;
  }

  onSubmit(): void {
    this.errorMessage.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    const { email, password } = this.form.getRawValue();

    this.api.login(email!, password!).subscribe({
      next: () => {
        this.submitting.set(false);
        this.router.navigate(['/admin-portal/overview']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.error?.message ?? 'Login failed.');
      },
    });
  }
}
