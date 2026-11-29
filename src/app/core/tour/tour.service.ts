import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { driver, DriveStep } from 'driver.js';

import { TokenStorage } from '../auth/token-storage.service';
import { PermissionsService } from '../roles/permissions.service';

const STORAGE_PREFIX = 'fitnexus-tour-seen:';

/** First-login guided walkthrough, built on driver.js (free/MIT,
 * zero-dependency — see the sidebar's `data-tour="nav-<SCREEN>"`
 * attributes this targets). Runs at most once per user: "seen" is
 * tracked in localStorage keyed by the user's own id, so it survives
 * refreshes/new tabs but is purely a per-browser convenience, not
 * synced across devices — same tradeoff as every other localStorage
 * use in this app (see the Artifact browser-storage rules this
 * mirrors for the Angular app itself). A user can always re-trigger
 * it manually via replay() (wire this up to a "Show tour again" link
 * in Settings/Help whenever that's added).
 *
 * Steps that need a screen the user can't actually read (per the
 * permission matrix) are skipped rather than shown pointing at
 * nothing — see buildSteps(). */
@Injectable({ providedIn: 'root' })
export class TourService {
  private router = inject(Router);
  private tokenStorage = inject(TokenStorage);
  private permissions = inject(PermissionsService);

  private storageKey(): string | null {
    const email = this.tokenStorage.getEmail();
    return email ? `${STORAGE_PREFIX}${email}` : null;
  }

  private hasSeen(): boolean {
    const key = this.storageKey();
    if (!key) return true; // no identifiable user — don't show, don't crash
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return true;
    }
  }

  private markSeen(): void {
    const key = this.storageKey();
    if (!key) return;
    try {
      localStorage.setItem(key, '1');
    } catch {
      // Private window / blocked storage — fine to just skip persisting.
    }
  }

  /** Call once from Layout's ngOnInit. No-ops if already seen, if this
   * is a staff (non-Owner) login (the tour is written for the Owner's
   * first-time setup flow), or if browser storage isn't available. */
  maybeStart(): void {
    if (!this.tokenStorage.isOwner() || this.hasSeen()) {
      return;
    }
    this.start();
  }

  /** Manually re-run the tour regardless of "seen" state. */
  replay(): void {
    this.start();
  }

  private start(): void {
    const steps = this.buildSteps();
    if (!steps.length) return;

    const d = driver({
      showProgress: true,
      allowClose: true,
      overlayOpacity: 0.55,
      steps,
      onDestroyStarted: () => {
        this.markSeen();
        d.destroy();
      },
      onPopoverRender: undefined,
    });

    // Give the sidenav a tick to render the targeted elements after
    // navigation, rather than driver.js failing to find them.
    setTimeout(() => d.drive(), 150);
  }

  private step(selectorOrNone: string | null, title: string, description: string, side: 'left' | 'right' | 'top' | 'bottom' = 'right'): DriveStep | null {
    if (selectorOrNone) {
      const el = document.querySelector(selectorOrNone);
      if (!el) return null; // screen hidden by permissions, or not rendered — skip, don't point at nothing
      return { element: selectorOrNone, popover: { title, description, side, align: 'start' } };
    }
    return { popover: { title, description } };
  }

  // Ids used only as tour-anchor selectors, not real PermissionScreen
  // values (e.g. Roles & Permissions is ownerOnly, not screen-gated) —
  // these skip the canRead() check entirely below, since the tour as a
  // whole only ever runs for the Owner (see maybeStart()) and an
  // ownerOnly nav item is therefore always visible to them regardless.
  private static readonly OWNER_ONLY_TOUR_IDS = new Set(['ROLE_PERMISSIONS']);

  private buildSteps(): DriveStep[] {
    const canRead = (screen: string) => this.permissions.canRead(screen as never);

    // Starts from Plans, not Dashboard/Branches — by the time this
    // runs (right after the Owner creates their first branch, see
    // branches-page.component.ts), Branches is already done and
    // doesn't need its own step anymore.
    const candidates: Array<[string | null, string, string]> = [
      [null, 'Welcome to FitNexus 👋', "You've created your first branch — let's take a quick look at what's next. You can skip this anytime."],
      ['[data-tour="nav-PLANS"]', 'Plans & Offers', 'Define your membership plans and any offers before adding members.'],
      ['[data-tour="nav-EMPLOYEES"]', 'Employees', "Add your staff here, and create their logins so they can use FitNexus themselves."],
      ['[data-tour="nav-MEMBERS"]', 'Members', 'Add and manage your gym members, their plans, and check-ins here.'],
      ['[data-tour="nav-ATTENDANCE"]', 'Attendance', 'Track staff attendance, punches, and biometric devices here.'],
      ['[data-tour="nav-NOTIFICATIONS"]', 'Notifications', 'Configure WhatsApp/notification alerts for your team here.'],
      ['[data-tour="nav-LEAVES"]', 'Leave Settings', "Set up your team's leave policies and approval rules here."],
      ['[data-tour="nav-ROLE_PERMISSIONS"]', 'Roles & Permissions', 'Control exactly what each role can see and do across the app.'],
    ];

    const steps: DriveStep[] = [];
    for (const [selector, title, description] of candidates) {
      if (selector) {
        const screen = selector.match(/nav-([A-Z_]+)/)?.[1];
        if (screen && !TourService.OWNER_ONLY_TOUR_IDS.has(screen) && !canRead(screen)) continue;
      }
      const built = this.step(selector, title, description);
      if (built) steps.push(built);
    }
    return steps;
  }
}
