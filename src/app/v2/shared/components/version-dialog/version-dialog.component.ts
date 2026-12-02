import { Component, inject, model, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { APP_VERSION } from '../../../../../environments/version';
import { BackendVersion, VersionApiService } from '../../../../core/version/version-api.service';

/** "Deployed Version" — opened from the header's profile menu via
 * `versionVisible`. Pure info panel: the frontend's own version (baked in
 * at build time, see environments/version.ts) side by side with whatever
 * version the backend currently reports live from `/api/version`, so a
 * mismatch after a deploy that only landed on one side is obvious at a
 * glance. Direct migration of the old shared/version-dialog (PrimeNG
 * p-dialog) onto nz-modal + Tailwind — every field it showed is preserved. */
@Component({
  selector: 'app-version-dialog',
  imports: [CommonModule, NzModalModule, NzButtonModule, NzIconModule, NzTooltipModule, TranslatePipe],
  template: `
    <nz-modal
      [(nzVisible)]="visible"
      nzTitle=""
      [nzFooter]="null"
      nzWidth="26rem"
      [nzBodyStyle]="{ 'max-height': 'calc(100vh - 48px)', 'overflow-y': 'auto', padding: '0' }"
      (nzOnCancel)="close()"
      (nzAfterOpen)="onShow()"
    >
      <ng-container *nzModalContent>
        <div class="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 shrink-0">
            <span nz-icon nzType="info-circle" class="text-base text-blue-600 dark:text-blue-400"></span>
          </span>
          <div class="flex-1 min-w-0 flex flex-col">
            <span class="text-sm font-bold text-gray-800 dark:text-gray-100">{{ 'versionDialog.title' | translate }}</span>
            <span class="text-xs text-gray-400 dark:text-gray-500">{{ frontend.version ? ('v' + frontend.version) : '' }}</span>
          </div>
        </div>

        <div class="p-3 bg-gray-50/60 dark:bg-gray-950/40 space-y-3">
          <!-- Frontend -->
          <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-3">
            <div class="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-2">
              {{ 'versionDialog.frontend' | translate }}
            </div>
            <div class="flex flex-col divide-y divide-gray-100 dark:divide-gray-700/60">
              <div class="flex items-center justify-between gap-3 py-1.5">
                <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'versionDialog.versionNumber' | translate }}</span>
                <span class="text-sm font-bold font-mono text-blue-600 dark:text-blue-400">v{{ frontend.version }}</span>
              </div>
              <div class="flex items-center justify-between gap-3 py-1.5">
                <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'versionDialog.builtAt' | translate }}</span>
                <span class="text-sm text-right text-gray-800 dark:text-gray-100 font-mono">{{ frontend.buildTime | date: 'medium' }}</span>
              </div>
            </div>
          </div>

          <!-- Backend -->
          <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-3">
            <div class="flex items-center justify-between mb-2">
              <div class="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                {{ 'versionDialog.backend' | translate }}
              </div>
              <button
                nz-button
                nz-tooltip
                nzType="text"
                nzShape="circle"
                nzSize="small"
                class="!flex items-center justify-center text-gray-500 dark:!text-gray-300"
                [nzTooltipTitle]="'versionDialog.refresh' | translate"
                [disabled]="backendLoading()"
                (click)="loadBackend()"
              >
                <span nz-icon nzType="reload" class="text-sm" [class.animate-spin]="backendLoading()"></span>
              </button>
            </div>

            @if (backendLoading()) {
              <p class="text-sm text-gray-400 dark:text-gray-500 m-0">{{ 'common.loading' | translate }}</p>
            } @else if (backendError()) {
              <p class="text-sm text-red-600 dark:text-red-400 mb-2">{{ 'versionDialog.checkFailed' | translate }}</p>
              <button nz-button nzType="default" nzSize="small" (click)="loadBackend()">
                {{ 'versionDialog.retry' | translate }}
              </button>
            } @else if (backend(); as b) {
              <div class="flex flex-col divide-y divide-gray-100 dark:divide-gray-700/60">
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'versionDialog.versionNumber' | translate }}</span>
                  <span class="text-sm font-bold font-mono text-blue-600 dark:text-blue-400">v{{ b.version }}</span>
                </div>
                <div class="flex items-center justify-between gap-3 py-1.5">
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ 'versionDialog.startedAt' | translate }}</span>
                  <span class="text-sm text-right text-gray-800 dark:text-gray-100 font-mono">{{ b.startedAt | date: 'medium' }}</span>
                </div>
              </div>
            }
          </div>
        </div>
      </ng-container>
    </nz-modal>
  `,
})
export class VersionDialog {
  private versionApi = inject(VersionApiService);

  visible = model(false);

  frontend = APP_VERSION;

  backend = signal<BackendVersion | null>(null);
  backendLoading = signal(false);
  backendError = signal(false);

  onShow(): void {
    this.loadBackend();
  }

  loadBackend(): void {
    this.backendLoading.set(true);
    this.backendError.set(false);
    this.versionApi.get().subscribe({
      next: (v) => {
        this.backendLoading.set(false);
        this.backend.set(v);
      },
      error: () => {
        this.backendLoading.set(false);
        this.backendError.set(true);
      },
    });
  }

  close(): void {
    this.visible.set(false);
  }
}
