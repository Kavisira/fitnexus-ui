import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { forkJoin } from 'rxjs';

import {
  PermissionScreen,
  RolePermission,
  RolePermissionApiService,
  StaffRole,
} from '../../../../core/roles/role-permission-api.service';
import { ToastService } from '../../../../core/toast/toast.service';

// Fixed row/column order — kept here (not just derived from whatever the
// backend returns) so the table always shows a full grid even before
// RolesService.ensureSeeded has run for a given cell. Mirrors the v1 screen
// exactly.
const ROLES: StaffRole[] = ['BRANCH_MANAGER', 'TRAINER', 'FRONT_DESK', 'STAFF'];
// DASHBOARD is deliberately excluded — it's always-on for every role
// (server-enforced in RolesService.can/getForRole) and has no write action,
// so there's nothing here for an owner to configure.
const SCREENS: PermissionScreen[] = [
  'EMPLOYEES',
  'ATTENDANCE',
  'LEADS',
  'NOTIFICATIONS',
  'BRANCHES',
  'MEMBERS',
  'PLANS',
  'EXPENSES',
  'LEAVES',
  'FORMS',
  'FITNESS',
];

const ROLE_LABELS: Record<StaffRole, string> = {
  BRANCH_MANAGER: 'Manager',
  TRAINER: 'Trainer',
  FRONT_DESK: 'Front desk',
  STAFF: 'Other staff',
};

const SCREEN_LABELS: Record<PermissionScreen, string> = {
  DASHBOARD: 'Dashboard',
  EMPLOYEES: 'Employees',
  ATTENDANCE: 'Attendance',
  LEADS: 'Leads',
  NOTIFICATIONS: 'Notifications',
  BRANCHES: 'Branches',
  MEMBERS: 'Members',
  PLANS: 'Plans & Packages',
  EXPENSES: 'Expenses',
  LEAVES: 'Leave Management',
  FORMS: 'Forms',
  FITNESS: 'Fitness',
};

interface Cell {
  role: StaffRole;
  screen: PermissionScreen;
  canRead: boolean;
  canWrite: boolean;
}

type Matrix = Record<string, Record<string, Cell>>;

/**
 * Roles & Permissions — an editable role x screen matrix (view/edit
 * toggles), owner-only (see app.routes.ts's ownerGuard on this path — this
 * screen configures the matrix that PermissionsService/PermissionGuard
 * read everywhere else, so it must never be reachable by anyone it governs).
 *
 * Trainer/Manager/Front Desk/Other Staff all start with full access on
 * every screen (including ones that don't exist yet) — this screen lets
 * that be narrowed later without a code change.
 *
 * Toggling a cell only edits local state — nothing is sent to the server
 * until "Save changes" is clicked, and that button is disabled until at
 * least one cell actually differs from what was last loaded/saved (same
 * dirty-tracking pattern as Leave Management / Notification Settings).
 * Only the cells that changed are sent, in parallel, on Save.
 */
@Component({
  selector: 'app-v2-roles-permissions-page',
  imports: [NzButtonModule, NzIconModule, NzTooltipModule],
  template: `
    <div class="flex flex-col flex-1 min-w-0 space-y-4">
      <div class="bg-white dark:bg-gray-800/60 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-xs overflow-hidden">
        <!-- Header -->
        <div class="flex items-center gap-3 px-6 pt-4 pb-3">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-900/30 shrink-0 leading-none">
            <span nz-icon nzType="safety-certificate" class="!text-base !leading-none text-blue-700 dark:text-blue-300"></span>
          </span>
          <div class="flex flex-col justify-center min-w-0 flex-1">
            <h2 class="text-base font-bold m-0 leading-tight text-gray-900 dark:text-white">Roles &amp; Permissions</h2>
            <p class="text-xs m-0 leading-tight text-gray-500 dark:text-gray-400">
              Control which screens Trainer, Manager, Front Desk, and other Staff can view and edit.
            </p>
          </div>
          @if (!loading()) {
            <div class="flex items-center gap-2 shrink-0">
              @if (isDirty()) {
                <span class="text-xs text-gray-500 dark:text-gray-400">Unsaved changes</span>
              }
              <button
                nz-button nzType="default" type="button"
                [disabled]="!isDirty() || saving()"
                (click)="discard()"
                class="!h-9 !rounded-lg !px-3"
              >
                Discard
              </button>
              <button
                nz-button nzType="primary" type="button"
                [disabled]="!isDirty() || saving()"
                [nzLoading]="saving()"
                (click)="save()"
                class="!h-9 !rounded-lg !px-4 !bg-blue-700 hover:!bg-blue-800 disabled:!bg-gray-200 disabled:!text-gray-400 disabled:!border-gray-200 dark:disabled:!bg-gray-700 dark:disabled:!text-gray-500 dark:disabled:!border-gray-700"
              >
                Save changes
              </button>
            </div>
          }
        </div>

        <div class="px-6 pb-4">
          @if (loading()) {
            <p class="text-sm text-gray-500 dark:text-gray-400 py-4">Loading permissions...</p>
          } @else {
            <!-- Legend -->
            <div class="flex items-center flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-500 dark:text-gray-400 pb-3">
              <span class="inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                <span nz-icon nzType="eye" class="!text-xs"></span>
                View
              </span>
              <span>Can open the screen and see its data</span>
              <span class="inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                <span nz-icon nzType="edit" class="!text-xs"></span>
                Edit
              </span>
              <span>Can also create, edit or delete</span>
            </div>

            <div class="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
              <table class="w-full min-w-[46rem] border-collapse">
                <thead>
                  <tr class="bg-gray-50 dark:bg-gray-900/60">
                    <th class="sticky left-0 z-[3] bg-gray-50 dark:bg-gray-900/60 text-left py-2 px-3 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400 min-w-[11rem]">
                      Screen
                    </th>
                    @for (role of roles; track role; let idx = $index) {
                      <th
                        [class.bg-gray-100]="idx % 2 === 1"
                        [class.dark:bg-gray-800]="idx % 2 === 1"
                        class="border-l-2 border-gray-200 dark:border-gray-700 text-center py-2 px-2 text-sm font-bold text-gray-900 dark:text-white"
                        colspan="2"
                      >
                        {{ roleLabel(role) }}
                      </th>
                    }
                  </tr>
                  <tr class="bg-gray-50 dark:bg-gray-900/60 border-b-2 border-gray-200 dark:border-gray-700">
                    <th class="sticky left-0 z-[3] bg-gray-50 dark:bg-gray-900/60"></th>
                    @for (role of roles; track role; let idx = $index) {
                      <th
                        [class.bg-gray-100]="idx % 2 === 1"
                        [class.dark:bg-gray-800]="idx % 2 === 1"
                        class="border-l-2 border-gray-200 dark:border-gray-700 text-center py-1.5 px-1 min-w-[3.25rem]"
                        nz-tooltip
                        nzTooltipTitle="View"
                      >
                        <span nz-icon nzType="eye" class="!text-xs text-gray-400 dark:text-gray-500"></span>
                      </th>
                      <th
                        [class.bg-gray-100]="idx % 2 === 1"
                        [class.dark:bg-gray-800]="idx % 2 === 1"
                        class="text-center py-1.5 px-1 min-w-[3.25rem]"
                        nz-tooltip
                        nzTooltipTitle="Edit"
                      >
                        <span nz-icon nzType="edit" class="!text-xs text-gray-400 dark:text-gray-500"></span>
                      </th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (screen of screens; track screen) {
                    <tr class="border-b border-gray-100 dark:border-gray-800 last:border-b-0 hover:bg-blue-50/60 dark:hover:bg-blue-900/10">
                      <td class="sticky left-0 z-[1] bg-white dark:bg-gray-800/60 group-hover:bg-inherit py-2 px-3 text-sm font-semibold text-gray-900 dark:text-white whitespace-nowrap">
                        {{ screenLabel(screen) }}
                        @if (screen === 'PLANS') {
                          <div class="text-[0.7rem] font-normal text-gray-400 dark:text-gray-500 whitespace-normal">Also controls Offers</div>
                        }
                      </td>
                      @for (role of roles; track role; let idx = $index) {
                        <td
                          [class.bg-gray-50]="idx % 2 === 1"
                          [class.dark:bg-gray-900/30]="idx % 2 === 1"
                          class="border-l-2 border-gray-200 dark:border-gray-700 text-center py-2 px-1"
                        >
                          <button
                            type="button"
                            [disabled]="saving()"
                            [attr.aria-pressed]="cell(role, screen).canRead"
                            [attr.aria-label]="roleLabel(role) + ' — ' + screenLabel(screen) + ' — View'"
                            (click)="toggleRead(role, screen)"
                            class="perm-toggle-btn inline-flex items-center justify-center w-7 h-7 rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                            [class.bg-blue-600]="cell(role, screen).canRead"
                            [class.border-blue-600]="cell(role, screen).canRead"
                            [class.perm-toggle-on]="cell(role, screen).canRead"
                            [class.bg-white]="!cell(role, screen).canRead"
                            [class.dark:bg-gray-900]="!cell(role, screen).canRead"
                            [class.border-gray-300]="!cell(role, screen).canRead"
                            [class.dark:border-gray-600]="!cell(role, screen).canRead"
                          >
                            <span nz-icon [nzType]="cell(role, screen).canRead ? 'check' : 'close'" class="!text-xs"></span>
                          </button>
                        </td>
                        <td
                          [class.bg-gray-50]="idx % 2 === 1"
                          [class.dark:bg-gray-900/30]="idx % 2 === 1"
                          class="text-center py-2 px-1"
                        >
                          <button
                            type="button"
                            [disabled]="saving() || !cell(role, screen).canRead"
                            [attr.aria-pressed]="cell(role, screen).canWrite"
                            [attr.aria-label]="roleLabel(role) + ' — ' + screenLabel(screen) + ' — Edit'"
                            nz-tooltip
                            [nzTooltipTitle]="!cell(role, screen).canRead ? 'Turn on View first' : ''"
                            (click)="toggleWrite(role, screen)"
                            class="perm-toggle-btn inline-flex items-center justify-center w-7 h-7 rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                            [class.bg-blue-600]="cell(role, screen).canWrite"
                            [class.border-blue-600]="cell(role, screen).canWrite"
                            [class.perm-toggle-on]="cell(role, screen).canWrite"
                            [class.bg-white]="!cell(role, screen).canWrite"
                            [class.dark:bg-gray-900]="!cell(role, screen).canWrite"
                            [class.border-gray-300]="!cell(role, screen).canWrite"
                            [class.dark:border-gray-600]="!cell(role, screen).canWrite"
                          >
                            <span nz-icon [nzType]="cell(role, screen).canWrite ? 'check' : 'close'" class="!text-xs"></span>
                          </button>
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  host: { class: 'flex flex-col flex-1 min-h-0 min-w-0 w-full max-w-full' },
})
export class V2RolesPermissionsPageComponent implements OnInit {
  private api = inject(RolePermissionApiService);
  private toast = inject(ToastService);

  loading = signal(false);
  saving = signal(false);
  roles = ROLES;
  screens = SCREENS;

  // role -> screen -> Cell, built from the flat API list so the template can
  // do a simple two-level lookup per grid cell. `matrix` is the working copy
  // the toggles read/write; `savedMatrix` is the last known-persisted state,
  // used both to detect dirtiness and to diff against on Save (so only
  // changed cells are sent) and to restore on Discard.
  matrix = signal<Matrix>({});
  private savedMatrix: Matrix = {};

  // True as soon as any cell differs from savedMatrix — drives the
  // Save/Discard buttons' disabled state.
  isDirty = computed(() => {
    const current = this.matrix();
    for (const role of this.roles) {
      for (const screen of this.screens) {
        const a = current[role]?.[screen];
        const b = this.savedMatrix[role]?.[screen];
        if (!a || !b || a.canRead !== b.canRead || a.canWrite !== b.canWrite) {
          return true;
        }
      }
    }
    return false;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.list().subscribe({
      next: (rows) => {
        this.loading.set(false);
        const built = this.buildMatrix(rows);
        this.matrix.set(built);
        this.savedMatrix = this.cloneMatrix(built);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Could not load permissions. Please try again.');
      },
    });
  }

  private buildMatrix(rows: RolePermission[]): Matrix {
    const byKey = new Map(rows.map((r) => [`${r.role}:${r.screen}`, r]));
    const matrix: Matrix = {};
    for (const role of ROLES) {
      matrix[role] = {};
      for (const screen of SCREENS) {
        const row = byKey.get(`${role}:${screen}`);
        matrix[role][screen] = {
          role,
          screen,
          canRead: row?.canRead ?? true,
          canWrite: row?.canWrite ?? true,
        };
      }
    }
    return matrix;
  }

  private cloneMatrix(matrix: Matrix): Matrix {
    const clone: Matrix = {};
    for (const role of Object.keys(matrix)) {
      clone[role] = {};
      for (const screen of Object.keys(matrix[role])) {
        clone[role][screen] = { ...matrix[role][screen] };
      }
    }
    return clone;
  }

  cell(role: StaffRole, screen: PermissionScreen): Cell {
    return this.matrix()[role][screen];
  }

  roleLabel(role: StaffRole): string {
    return ROLE_LABELS[role];
  }

  screenLabel(screen: PermissionScreen): string {
    return SCREEN_LABELS[screen];
  }

  // ---- Local-only edits — no API call, just updates `matrix` ----

  toggleRead(role: StaffRole, screen: PermissionScreen): void {
    const current = this.cell(role, screen);
    // Turning read off also turns write off — write implies read (same
    // rule the backend enforces in RolesService.updateCell).
    this.setCell(role, screen, !current.canRead, current.canRead ? false : current.canWrite);
  }

  toggleWrite(role: StaffRole, screen: PermissionScreen): void {
    const current = this.cell(role, screen);
    // Turning write on also turns read on.
    this.setCell(role, screen, current.canWrite ? current.canRead : true, !current.canWrite);
  }

  private setCell(role: StaffRole, screen: PermissionScreen, canRead: boolean, canWrite: boolean): void {
    this.matrix.update((m) => ({
      ...m,
      [role]: { ...m[role], [screen]: { role, screen, canRead, canWrite } },
    }));
  }

  // ---- Save / Discard ----

  /** Reverts every unsaved edit back to the last loaded/saved state. */
  discard(): void {
    this.matrix.set(this.cloneMatrix(this.savedMatrix));
  }

  /** Sends only the cells that actually changed since the last load/save,
   * all in parallel, then adopts the result as the new saved baseline. */
  save(): void {
    if (!this.isDirty() || this.saving()) {
      return;
    }

    const current = this.matrix();
    const changed: Cell[] = [];
    for (const role of this.roles) {
      for (const screen of this.screens) {
        const a = current[role][screen];
        const b = this.savedMatrix[role]?.[screen];
        if (!b || a.canRead !== b.canRead || a.canWrite !== b.canWrite) {
          changed.push(a);
        }
      }
    }
    if (!changed.length) {
      return;
    }

    this.saving.set(true);
    const requests = changed.map((c) => this.api.update(c.role, c.screen, c.canRead, c.canWrite));

    forkJoin(requests).subscribe({
      next: (updatedRows) => {
        this.saving.set(false);
        this.matrix.update((m) => {
          const next = this.cloneMatrix(m);
          for (const row of updatedRows) {
            next[row.role][row.screen] = {
              role: row.role,
              screen: row.screen,
              canRead: row.canRead,
              canWrite: row.canWrite,
            };
          }
          return next;
        });
        this.savedMatrix = this.cloneMatrix(this.matrix());
        this.toast.success('Permissions saved.');
      },
      error: () => {
        this.saving.set(false);
        this.toast.error('Could not save that change. Please try again.');
        // Re-pull from the server so the grid can't end up straddling a
        // partially-applied batch (some of the parallel requests may have
        // succeeded before one failed).
        this.load();
      },
    });
  }
}
