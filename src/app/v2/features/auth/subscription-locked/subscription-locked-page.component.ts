import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';

import { TokenStorage } from '../../../../core/auth/token-storage.service';
import { AuthApiService } from '../../../../core/auth/auth-api.service';
import { PermissionsService } from '../../../../core/roles/permissions.service';
import { SubscriptionStatusService } from '../../../../core/auth/subscription-status.service';
import { ThemeToggleComponent } from '../../../shared/components/theme-toggle/theme-toggle.component';

/**
 * The hard-lockout page. Rendered OUTSIDE the v2 shell (same pattern as
 * the Select-Plan page) — no sidebar, no top nav, nothing else
 * reachable from here — so it can't be worked around by anything the
 * shell would otherwise render around it. subscriptionGuard
 * (core/auth/auth.guard.ts) sends every navigation here the instant an
 * org's trial/paid period has run out, except /billing itself
 * (Owner-only, per ownerGuard) and this route.
 *
 * Deliberately a blank "upgrade to continue" wall, not a data-flavored
 * teaser — no member counts, no branch names, nothing that makes
 * staying unpaid feel comfortable enough to put off renewing.
 *
 * Owner vs. staff: billing actions are Owner-only everywhere else in
 * this app (see BillingController/ownerGuard), so a staff login that
 * lands here has no path to actually fix this themselves — they see a
 * plain "ask the owner" message and no "Go to Billing" button at all,
 * rather than a button that would just 403/redirect them straight back
 * here anyway.
 */
@Component({
  selector: 'app-v2-subscription-locked-page',
  imports: [NzButtonModule, NzIconModule, ThemeToggleComponent],
  templateUrl: './subscription-locked-page.component.html',
})
export class V2SubscriptionLockedPageComponent {
  private router = inject(Router);
  private tokenStorage = inject(TokenStorage);
  private authApi = inject(AuthApiService);
  private permissions = inject(PermissionsService);
  private subscriptionStatus = inject(SubscriptionStatusService);

  readonly isOwner = this.tokenStorage.isOwner();

  goToBilling(): void {
    this.router.navigateByUrl('/billing');
  }

  logout(): void {
    this.authApi.logout().subscribe({ next: () => {}, error: () => {} });
    this.tokenStorage.clear();
    this.permissions.clear();
    this.subscriptionStatus.clear();
    this.router.navigateByUrl('/login');
  }
}
