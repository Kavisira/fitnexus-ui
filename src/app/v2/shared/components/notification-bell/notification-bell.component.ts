import { Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

import { NotificationStore, NotificationCategory } from '../../../../core/notifications/notification-store.service';
import { AppNotification, NotificationSeverity } from '../../../../core/notifications/notification-api.service';
import { TranslationService } from '../../../../core/i18n/translation.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { NotificationViewAll } from '../notification-view-all/notification-view-all.component';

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

/**
 * Bell icon + unread badge + dropdown panel, ng-zorro + Tailwind version
 * of the old PrimeNG `app-notification-bell`. Same grouped-by-category
 * structure, same actions (expand/collapse group, mark one read on
 * click, delete a read item, mark all read, open "view all").
 */
@Component({
  selector: 'app-notification-bell',
  imports: [CommonModule, NzButtonModule, NzDropdownModule, NzIconModule, NzTooltipModule, TranslatePipe, NotificationViewAll],
  template: `
    <button
      nz-button
      nz-dropdown
      nz-tooltip
      nzType="text"
      nzShape="circle"
      [nzDropdownMenu]="panel"
      [nzClickHide]="false"
      nzTrigger="click"
      [nzTooltipTitle]="'notifications.title' | translate"
      nzTooltipPlacement="bottom"
      class="!flex items-center justify-center !text-gray-600 dark:!text-gray-100 hover:!text-blue-600 dark:hover:!text-blue-400"
      [class.bell-shaking]="shaking()"
      aria-label="Notifications"
    >
      <!-- A dedicated, isolated positioning context for the icon + badge —
           not the <button> itself — so the badge's position never shifts
           if ng-zorro's dropdown trigger mutates the button's own layout
           when the panel opens. -->
      <span class="relative inline-flex items-center justify-center w-5 h-5">
        <span nz-icon nzType="bell" class="text-lg leading-none"></span>
        @if (store.unreadGroupCount() > 0) {
          <span
            class="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold !text-white leading-none rounded-full bg-red-500 shadow-xs ring-2 ring-white dark:ring-gray-900"
          >
            <span class="translate-y-[0.5px]">{{ store.unreadGroupCount() }}</span>
          </span>
        }
      </span>
    </button>

    <nz-dropdown-menu #panel="nzDropdownMenu">
      <div class="w-88 max-w-[calc(100vw-2rem)] rounded-2xl shadow-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-gray-100 dark:border-gray-800">
          <span class="text-sm font-bold text-gray-800 dark:text-gray-100">{{ 'notifications.title' | translate }}</span>
          @if (store.unreadGroupCount() > 0) {
            <button
              nz-button
              nzType="link"
              (click)="markAllRead()"
              class="!p-0 !h-auto text-xs font-semibold !text-blue-600 dark:!text-blue-400 hover:!underline"
            >
              {{ 'notifications.markAllRead' | translate }}
            </button>
          }
        </div>

        <div class="max-h-96 overflow-y-auto">
          @if (!store.loaded()) {
            <div class="py-8 text-center text-xs text-gray-400">{{ 'notifications.loading' | translate }}</div>
          } @else if (store.groups().length === 0) {
            <div class="flex flex-col items-center gap-2 py-9 text-gray-400 dark:text-gray-500">
              <span nz-icon nzType="bell" class="text-2xl"></span>
              <span class="text-xs">{{ 'notifications.empty' | translate }}</span>
            </div>
          } @else {
            <div class="p-1.5 space-y-1.5">
              @for (group of store.groups(); track group.category) {
                <div class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs overflow-hidden">
                  <button
                    type="button"
                    (click)="toggleCategory(group.category)"
                    class="w-full flex items-center gap-2 px-2.5 py-2 text-left bg-transparent border-0 cursor-pointer"
                  >
                    <span nz-icon [nzType]="categoryIcon(group.category)" class="text-sm text-blue-600 dark:text-blue-400"></span>
                    <span class="flex-1 text-xs font-semibold text-gray-700 dark:text-gray-200">{{ categoryLabel(group.category) }}</span>
                    @if (group.unreadCount > 0) {
                      <span class="flex items-center justify-center min-w-4 h-4 px-1 text-[10px] font-bold leading-none rounded-full bg-red-500 text-white">
                        {{ group.unreadCount }}
                      </span>
                    }
                    <span class="text-[11px] text-gray-400">({{ group.items.length }})</span>
                    <span nz-icon [nzType]="isExpanded(group.category) ? 'down' : 'right'" class="text-[10px] text-gray-400"></span>
                  </button>

                  @if (isExpanded(group.category)) {
                    <ul class="list-none m-0 p-1 pt-0 space-y-1">
                      @for (n of group.items; track n.id) {
                        <li
                          (click)="onNotificationClick(n)"
                          class="flex items-start gap-2 px-2 py-1.5 rounded-lg border-l-[3px] cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800"
                          [class]="severityBorder(n.severity)"
                          [class.font-medium]="!n.read"
                          [ngClass]="!n.read ? severityBgUnread(n.severity) : ''"
                        >
                          <div class="flex-1 min-w-0 flex flex-col gap-0.5">
                            <span class="text-xs font-bold text-gray-800 dark:text-gray-100">{{ n.title }}</span>
                            <span class="text-xs text-gray-600 dark:text-gray-300 leading-snug">{{ n.message }}</span>
                            <span class="text-[10px] text-gray-400 dark:text-gray-500">{{ n.createdAt | date: 'MMM d, h:mm a' }}</span>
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

        <div class="p-1.5 border-t border-gray-100 dark:border-gray-800">
          <button
            nz-button
            nzType="text"
            nzBlock
            (click)="openViewAll()"
            class="!text-xs !font-semibold !text-gray-600 dark:!text-gray-300 hover:!text-blue-600 dark:hover:!text-blue-400"
          >
            {{ 'notifications.viewAll' | translate }}
          </button>
        </div>
      </div>
    </nz-dropdown-menu>

    <app-notification-view-all [(visible)]="viewAllVisible"></app-notification-view-all>
  `,
  styles: [
    `
      @keyframes bell-shake {
        0%, 100% { transform: rotate(0deg); }
        15% { transform: rotate(14deg); }
        30% { transform: rotate(-12deg); }
        45% { transform: rotate(9deg); }
        60% { transform: rotate(-7deg); }
        75% { transform: rotate(4deg); }
      }
      .bell-shaking span[nz-icon] {
        animation: bell-shake 0.6s ease-in-out;
        transform-origin: top center;
        display: inline-block;
      }
    `,
  ],
  host: { class: 'inline-block' },
})
export class NotificationBellComponent {
  private i18n = inject(TranslationService);

  store = inject(NotificationStore);

  expanded = signal<Set<NotificationCategory>>(new Set());
  viewAllVisible = signal(false);

  // Brief shake/pulse animation whenever a new notification arrives —
  // watches the store's bellPulse counter rather than the notification
  // list itself, so a batch of several arrivals (e.g. the cron firing
  // for 5 birthdays at once) only pulses once per store update, not
  // once per item.
  shaking = signal(false);

  constructor() {
    effect(() => {
      this.store.bellPulse(); // track it
      if (!this.store.loaded()) {
        return; // don't animate on the very first load
      }
      this.shaking.set(true);
      setTimeout(() => this.shaking.set(false), 600);
    });
  }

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

  openViewAll(): void {
    this.viewAllVisible.set(true);
  }
}
