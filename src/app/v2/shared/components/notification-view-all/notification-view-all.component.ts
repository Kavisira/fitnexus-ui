import { Component, inject, model, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

import { NotificationStore, NotificationCategory } from '../../../../core/notifications/notification-store.service';
import { AppNotification, NotificationSeverity } from '../../../../core/notifications/notification-api.service';
import { TranslationService } from '../../../../core/i18n/translation.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';

const CATEGORY_ICON: Record<NotificationCategory, string> = {
  LEADS: 'user-add',
  BIRTHDAYS: 'heart',
  RENEWALS: 'reload',
};

const CATEGORY_LABEL_KEY: Record<NotificationCategory, string> = {
  LEADS: 'notifications.categoryLeads',
  BIRTHDAYS: 'notifications.categoryBirthdays',
  RENEWALS: 'notifications.categoryRenewals',
};

const SEVERITY_BORDER: Record<NotificationSeverity, string> = {
  INFO: 'border-blue-400',
  WARNING: 'border-orange-400',
  URGENT: 'border-red-500',
};

const SEVERITY_BG_UNREAD: Record<NotificationSeverity, string> = {
  INFO: 'bg-blue-50 dark:bg-blue-950/30',
  WARNING: 'bg-orange-50 dark:bg-orange-950/20',
  URGENT: 'bg-red-50 dark:bg-red-950/20',
};

/** The large "view all notifications" modal — same grouped structure as the
 * bell dropdown, but with room to actually browse full history plus a bulk
 * "clear all read" action. Reads off the same NotificationStore the dropdown
 * does, so no separate fetch is needed. Unlike the dropdown, every category
 * is expanded by default since the whole point of this screen is browsing. */
@Component({
  selector: 'app-notification-view-all',
  imports: [CommonModule, NzModalModule, NzButtonModule, NzIconModule, NzTooltipModule, TranslatePipe],
  template: `
    <nz-modal
      [(nzVisible)]="visible"
      nzTitle=""
      [nzFooter]="null"
      nzWidth="56rem"
      [nzBodyStyle]="{ 'max-height': 'calc(100vh - 48px)', 'overflow-y': 'auto', padding: '0' }"
      (nzOnCancel)="close()"
    >
      <ng-container *nzModalContent>
        <div class="flex items-center gap-2.5 px-4 py-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 shrink-0">
            <span nz-icon nzType="bell" class="text-base text-blue-600 dark:text-blue-400"></span>
          </span>
          <div class="flex-1 min-w-0 flex flex-col">
            <span class="text-sm font-bold text-gray-800 dark:text-gray-100">{{ 'notifications.viewAll' | translate }}</span>
            <span class="text-xs text-gray-400 dark:text-gray-500">
              {{ store.notifications().length }} {{ 'notifications.title' | translate }}
            </span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            @if (store.unreadGroupCount() > 0) {
              <button nz-button nzType="link" (click)="markAllRead()" class="!p-0 !h-auto text-xs font-semibold !text-blue-600 dark:!text-blue-400 hover:!underline">
                {{ 'notifications.markAllRead' | translate }}
              </button>
            }
            <button nz-button nzType="link" (click)="clearAllRead()" class="!p-0 !h-auto !ml-3 text-xs font-semibold !text-red-500 dark:!text-red-400 hover:!underline">
              <span nz-icon nzType="delete" class="text-xs mr-1"></span>
              {{ 'notifications.clearAllRead' | translate }}
            </button>
          </div>
        </div>

        <div class="p-3 bg-gray-50/60 dark:bg-gray-950/40 min-h-[420px]">
          @if (store.groups().length === 0) {
            <div class="flex flex-col items-center gap-2 py-16 text-gray-400 dark:text-gray-500">
              <span nz-icon nzType="bell" class="text-3xl"></span>
              <span class="text-sm">{{ 'notifications.empty' | translate }}</span>
            </div>
          } @else {
            <div class="space-y-2">
              @for (group of store.groups(); track group.category) {
                <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs overflow-hidden">
                  <button
                    type="button"
                    (click)="toggleCategory(group.category)"
                    class="w-full flex items-center gap-2 px-3 py-2.5 text-left bg-transparent border-0 cursor-pointer"
                  >
                    <span nz-icon [nzType]="categoryIcon(group.category)" class="text-sm text-blue-600 dark:text-blue-400"></span>
                    <span class="flex-1 text-sm font-semibold text-gray-700 dark:text-gray-200">{{ categoryLabel(group.category) }}</span>
                    @if (group.unreadCount > 0) {
                      <span class="flex items-center justify-center min-w-4.5 h-4.5 px-1 text-[10px] font-bold leading-none rounded-full bg-red-500 text-white">
                        {{ group.unreadCount }}
                      </span>
                    }
                    <span class="text-xs text-gray-400">({{ group.items.length }})</span>
                    <span nz-icon [nzType]="isExpanded(group.category) ? 'down' : 'right'" class="text-[10px] text-gray-400"></span>
                  </button>

                  @if (isExpanded(group.category)) {
                    <ul class="list-none m-0 p-1.5 pt-0 space-y-1">
                      @for (n of group.items; track n.id) {
                        <li
                          (click)="onNotificationClick(n)"
                          class="flex items-start gap-2 px-2.5 py-2 rounded-lg border-l-[3px] cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800"
                          [class]="severityBorder(n.severity)"
                          [class.font-medium]="!n.read"
                          [ngClass]="!n.read ? severityBgUnread(n.severity) : ''"
                        >
                          <div class="flex-1 min-w-0 flex flex-col gap-0.5">
                            <span class="text-sm font-bold text-gray-800 dark:text-gray-100">{{ n.title }}</span>
                            <span class="text-xs text-gray-600 dark:text-gray-300 leading-snug">{{ n.message }}</span>
                            <span class="text-[10px] text-gray-400 dark:text-gray-500">{{ n.createdAt | date: 'MMM d, y · h:mm a' }}</span>
                          </div>
                          @if (n.read) {
                            <button
                              nz-button
                              nz-tooltip
                              nzType="text"
                              nzShape="circle"
                              nzSize="small"
                              [nzTooltipTitle]="'common.delete' | translate"
                              (click)="deleteNotification($event, n)"
                              class="!flex items-center justify-center shrink-0 !w-5 !h-5 !text-gray-400 hover:!text-red-500 dark:!text-gray-500 dark:hover:!text-red-400"
                            >
                              <span nz-icon nzType="close" class="text-xs"></span>
                            </button>
                          }
                        </li>
                      }
                    </ul>
                  }
                </div>
              }
            </div>
          }
        </div>
      </ng-container>
    </nz-modal>
  `,
})
export class NotificationViewAll {
  visible = model(false);

  private i18n = inject(TranslationService);
  store = inject(NotificationStore);

  // All expanded by default here (unlike the compact dropdown) — the whole
  // point of this screen is browsing, not a quick glance.
  expanded = signal<Set<NotificationCategory>>(
    new Set<NotificationCategory>(['LEADS', 'BIRTHDAYS', 'RENEWALS']),
  );

  toggleCategory(category: NotificationCategory): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  }

  isExpanded(category: NotificationCategory): boolean {
    return this.expanded().has(category);
  }

  categoryIcon(category: NotificationCategory): string {
    return CATEGORY_ICON[category];
  }

  categoryLabel(category: NotificationCategory): string {
    return this.i18n.t(CATEGORY_LABEL_KEY[category]);
  }

  severityBorder(severity: NotificationSeverity): string {
    return SEVERITY_BORDER[severity];
  }

  severityBgUnread(severity: NotificationSeverity): string {
    return SEVERITY_BG_UNREAD[severity];
  }

  onNotificationClick(notification: AppNotification): void {
    if (!notification.read) {
      this.store.markRead(notification.id);
    }
  }

  deleteNotification(event: Event, notification: AppNotification): void {
    event.stopPropagation();
    this.store.remove(notification.id);
  }

  markAllRead(): void {
    this.store.markAllRead();
  }

  clearAllRead(): void {
    this.store.removeAllRead();
  }

  close(): void {
    this.visible.set(false);
  }
}
