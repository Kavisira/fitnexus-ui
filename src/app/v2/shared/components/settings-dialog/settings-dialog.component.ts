import { Component, OnInit, inject, model, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { FormsModule } from '@angular/forms';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TranslationService, AVAILABLE_LANGUAGES, AppLanguage } from '../../../../core/i18n/translation.service';
import { TokenStorage } from '../../../../core/auth/token-storage.service';
import { OrganizationApiService } from '../../../../core/organization/organization-api.service';
import { ToastService } from '../../../../core/toast/toast.service';

// Logos are typically small already (a few hundred KB) and, unlike
// member/progress photos, are often PNGs with transparency — read as-is
// via FileReader rather than the canvas-recompress-to-JPEG pipeline
// used for photos, which would flatten transparency onto a white
// background. A plain size cap stands in for compression.
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** The "Settings" item in the v2 header's avatar popup menu opens this.
 * Scope is deliberately narrow — language and (Owner-only) organization
 * logo — everything else that used to live under "settings" conceptually
 * (notification preferences, theme) now has its own dedicated surface:
 * notification prefs moved to the Notification Settings screen, and theme
 * is the header's own theme-toggle button. Direct migration of the old
 * shared/settings-dialog (PrimeNG p-dialog) onto nz-modal + Tailwind —
 * every field it showed is preserved here. Both settings already save
 * themselves immediately (language on selection, logo on file pick), so
 * there is no separate "Save changes" button to add. */
@Component({
  selector: 'app-settings-dialog',
  imports: [CommonModule, FormsModule, NzModalModule, NzButtonModule, NzIconModule, NzSelectModule, TranslatePipe],
  template: `
    <nz-modal
      [(nzVisible)]="visible"
      nzTitle=""
      [nzFooter]="null"
      nzWidth="26rem"
      [nzBodyStyle]="{ 'max-height': 'calc(100vh - 48px)', 'overflow-y': 'auto', padding: '0' }"
      (nzOnCancel)="visible.set(false)"
    >
      <ng-container *nzModalContent>
        <div class="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 shrink-0">
            <span nz-icon nzType="setting" class="text-base text-blue-600 dark:text-blue-400"></span>
          </span>
          <div class="flex-1 min-w-0 flex flex-col">
            <span class="text-sm font-bold text-gray-800 dark:text-gray-100">{{ 'settings.title' | translate }}</span>
            <span class="text-xs text-gray-400 dark:text-gray-500">{{ 'settings.language' | translate }}</span>
          </div>
        </div>

        <div class="p-3 bg-gray-50/60 dark:bg-gray-950/40 space-y-4">
          <!-- Language -->
          <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-3.5">
            <label class="block text-sm font-semibold text-gray-800 dark:text-gray-100 mb-1.5" for="languageSelect">
              {{ 'settings.language' | translate }}
            </label>
            <nz-select id="languageSelect" class="w-full" [ngModel]="selectedLanguage" (ngModelChange)="selectedLanguage = $event">
              @for (lang of languages; track lang.code) {
                <nz-option [nzValue]="lang.code" [nzLabel]="lang.nativeName"></nz-option>
              }
            </nz-select>
            <p class="text-xs text-gray-400 dark:text-gray-500 mt-1.5 mb-0">{{ 'settings.languageHint' | translate }}</p>
          </div>

          <!-- Organization logo (Owner-only) -->
          @if (isOwner) {
            <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-3.5">
              <label class="block text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">
                {{ 'settings.orgLogo' | translate }}
              </label>
              <div class="flex items-center gap-3">
                @if (logoUrl()) {
                  <img [src]="logoUrl()" alt="" class="w-12 h-12 object-contain rounded-lg border border-gray-200 dark:border-gray-700 bg-white p-1" />
                } @else {
                  <div class="flex items-center justify-center w-12 h-12 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 text-gray-400 dark:text-gray-500">
                    <span nz-icon nzType="bank" class="text-lg"></span>
                  </div>
                }
                <div class="flex flex-col gap-1.5 items-start">
                  <label
                    class="inline-flex items-center px-2.5 py-1 rounded-md border border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-800 dark:text-gray-100 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/60"
                    [class.opacity-60]="savingLogo()"
                    [class.pointer-events-none]="savingLogo()"
                  >
                    {{ (logoUrl() ? 'settings.logoReplace' : 'settings.logoUpload') | translate }}
                    <input type="file" accept="image/*" [disabled]="savingLogo()" (change)="onLogoSelected($event)" hidden />
                  </label>
                  @if (logoUrl()) {
                    <button
                      nz-button
                      nzType="text"
                      nzSize="small"
                      class="!px-1 !text-red-600 dark:!text-red-400"
                      [disabled]="savingLogo()"
                      (click)="removeLogo()"
                    >
                      {{ 'common.delete' | translate }}
                    </button>
                  }
                </div>
              </div>
              <p class="text-xs text-gray-400 dark:text-gray-500 mt-2 mb-0">{{ 'settings.orgLogoHint' | translate }}</p>
            </div>
          }
        </div>
      </ng-container>
    </nz-modal>
  `,
})
export class SettingsDialog implements OnInit {
  private i18n = inject(TranslationService);
  private tokenStorage = inject(TokenStorage);
  private organizationApi = inject(OrganizationApiService);
  private toast = inject(ToastService);

  visible = model(false);

  readonly languages = AVAILABLE_LANGUAGES;

  get selectedLanguage(): AppLanguage {
    return this.i18n.lang();
  }

  set selectedLanguage(lang: AppLanguage) {
    this.i18n.setLang(lang);
  }

  isOwner = this.tokenStorage.isOwner();
  logoUrl = signal<string | null>(null);
  savingLogo = signal(false);

  ngOnInit(): void {
    if (this.isOwner) {
      this.organizationApi.mine().subscribe({
        next: (org) => this.logoUrl.set(org.logoUrl),
        error: () => {},
      });
    }
  }

  async onLogoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.toast.error(this.i18n.t('settings.logoInvalidType'));
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      this.toast.error(this.i18n.t('settings.logoTooLarge'));
      return;
    }

    this.savingLogo.set(true);
    const dataUrl = await readFileAsDataUrl(file);
    this.organizationApi.uploadLogo(dataUrl).subscribe({
      next: (org) => {
        this.savingLogo.set(false);
        this.logoUrl.set(org.logoUrl);
        this.toast.success(this.i18n.t('settings.logoSaved'));
      },
      error: () => {
        this.savingLogo.set(false);
        this.toast.error(this.i18n.t('settings.logoSaveError'));
      },
    });
  }

  removeLogo(): void {
    this.savingLogo.set(true);
    this.organizationApi.removeLogo().subscribe({
      next: (org) => {
        this.savingLogo.set(false);
        this.logoUrl.set(org.logoUrl);
      },
      error: () => {
        this.savingLogo.set(false);
        this.toast.error(this.i18n.t('settings.logoSaveError'));
      },
    });
  }
}
