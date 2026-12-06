import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { SessionKeepaliveService } from './core/auth/session-keepalive.service';
import { SessionExpiryModalComponent } from './core/auth/session-expiry-modal.component';

/** Root component. Toasts (NzMessageService) and confirmations (NzModalService)
 * render through NG-ZORRO's own overlay containers — see ToastService and
 * ConfirmService. The session-expiry warning is the one global thing
 * actually mounted here, since (unlike those two) it needs its own
 * persistent piece of UI state (the live countdown) rather than a
 * fire-and-forget imperative call — see SessionKeepaliveService. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SessionExpiryModalComponent],
  template: '<router-outlet></router-outlet><app-session-expiry-modal />',
})
export class App {
  private sessionKeepalive = inject(SessionKeepaliveService);

  constructor() {
    this.sessionKeepalive.start();
  }
}
