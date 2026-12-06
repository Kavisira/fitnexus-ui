import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { SessionKeepaliveService } from './session-keepalive.service';

/** The "still there?" idle-timeout warning — mounted once at the app
 * root (see App's template) and otherwise invisible; it only shows
 * itself once SessionKeepaliveService decides the user has been idle
 * with their session about to expire. Deliberately not dismissable
 * except via its own button or the countdown running out — this is a
 * security prompt, not an informational one. */
@Component({
  selector: 'app-session-expiry-modal',
  standalone: true,
  imports: [CommonModule, NzModalModule, NzButtonModule, NzIconModule],
  template: `
    <nz-modal
      [nzVisible]="session.showWarning()"
      nzTitle="Still there?"
      [nzClosable]="false"
      [nzMaskClosable]="false"
      [nzKeyboard]="false"
      [nzFooter]="null"
      [nzWidth]="360"
    >
      <div *nzModalContent class="text-center space-y-4 py-2">
        <span nz-icon nzType="clock-circle" class="text-4xl text-amber-500"></span>
        <p class="text-sm text-gray-600 dark:text-gray-300 m-0">
          You've been inactive for a while. For your security, you'll be signed out in
          <strong class="text-gray-900 dark:text-white">{{ session.secondsLeft() }}s</strong>.
        </p>
        <button
          nz-button
          nzType="primary"
          nzSize="large"
          class="w-full !rounded-xl !bg-blue-600 font-semibold"
          (click)="session.keepWorking()"
        >
          Keep me signed in
        </button>
      </div>
    </nz-modal>
  `,
})
export class SessionExpiryModalComponent {
  readonly session = inject(SessionKeepaliveService);
}
