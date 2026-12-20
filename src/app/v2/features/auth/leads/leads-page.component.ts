import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';

import { AuthApiService, MeResponse } from '../../../../core/auth/auth-api.service';
import { BranchStore } from '../../../../core/branches/branch-store.service';
import { ConfirmService } from '../../../../core/confirm/confirm.service';
import { EmployeeStore } from '../../../../core/employees/employee-store.service';
import { Lead, LeadApiService, LeadPayload } from '../../../../core/leads/lead-api.service';
import { LeadStatusFilterGroup, STATUS_FILTER_GROUP_STATUSES } from './services/lead.utils';
import { MemberApiService, MemberPayload } from '../../../../core/members/member-api.service';
import { PlanApiService, Plan } from '../../../../core/plans/plan-api.service';
import { OfferApiService, Offer } from '../../../../core/offers/offer-api.service';
import { PermissionsService } from '../../../../core/roles/permissions.service';
import { ToastService } from '../../../../core/toast/toast.service';
import { LeadCardGridComponent } from './components/lead-card-grid.component';
import { LeadDetailModalComponent } from './components/lead-detail-modal.component';
import { LeadFilterBarComponent } from './components/lead-filter-bar.component';
import { LeadFormModalComponent } from './components/lead-form-modal.component';
import { MemberFormModalComponent } from '../members/components/member-form-modal.component';
import { MemberFormService } from '../members/services/member-form.service';

/**
 * Leads — a sales/prospect CRM screen, chain-wide by default (an owner
 * sees every branch's leads; a staff login only sees leads they
 * created or are assigned to, entirely enforced server-side — see
 * LeadsController.ownScope / LeadsService). Shown as the same
 * card-grid pattern as Branches/Plans, with a status pill filter row
 * since status is the one dimension worth filtering on here.
 *
 * Converting a lead can optionally create its Member right here: when
 * staff conclude a lead as Converted, a popup asks whether a member
 * still needs adding — "Yes" opens the same MemberFormModalComponent
 * the Members page uses, pre-filled with the lead's name/phone/branch,
 * and the lead converts once that member is saved (see
 * onRequestAddMember/onAddMemberSave). "No" proceeds exactly like
 * before (plain status change + comment).
 */
@Component({
  selector: 'app-v2-leads-page',
  imports: [
    LeadFilterBarComponent,
    MemberFormModalComponent,
    LeadCardGridComponent, LeadFormModalComponent, LeadDetailModalComponent,
  ],
  // MemberFormModalComponent needs its own MemberFormService instance,
  // same as members-page.component.ts — it's @Injectable() (not
  // providedIn: 'root') precisely because its form-building logic is
  // meant to be scoped per host, not a true app-wide singleton.
  providers: [MemberFormService],
  template: `
    <div class="flex flex-col flex-1 min-w-0 space-y-4">
      <app-lead-filter-bar
        class="shrink-0"
        [canWrite]="canWrite()"
        [hasFilters]="hasFilters()"
        [(search)]="search"
        [(selectedStatuses)]="selectedStatuses"
        (clearFilters)="clearFilters()"
        (addLead)="openCreate()"
      ></app-lead-filter-bar>

      <app-lead-card-grid
        [leads]="filteredLeads()"
        [loading]="loading()"
        [canWrite]="canWrite()"
        (openDetail)="openDetail($event)"
        (openHistory)="openDetail($event, 1)"
        (deleteLead)="deleteLead($event)"
      ></app-lead-card-grid>

      <div class="text-xs text-gray-500 px-1">
        Showing <strong class="text-gray-900 dark:text-white">{{ filteredLeads().length }}</strong> of {{ leads().length }} leads
      </div>

      @if (createModalVisible()) {
        <app-lead-form-modal
          [saving]="saving()"
          [serverError]="serverError()"
          [branchOptions]="branchOptions()"
          [employeeOptions]="employeeOptions()"
          [canReadBranches]="canReadBranches()"
          [canReadEmployees]="canReadEmployees()"
          [defaultBranchId]="defaultBranchId()"
          [defaultAssignedToEmployeeId]="defaultAssignedToEmployeeId()"
          (cancel)="createModalVisible.set(false)"
          (save)="onCreate($event)"
        ></app-lead-form-modal>
      }

      @if (detailLead(); as lead) {
        <app-lead-detail-modal
          #detailModal
          [lead]="lead"
          [initialTab]="detailInitialTab()"
          [saving]="saving()"
          [savingNote]="savingNote()"
          [serverError]="serverError()"
          [canWrite]="canWrite()"
          [branchOptions]="branchOptions()"
          [employeeOptions]="employeeOptions()"
          [canReadBranches]="canReadBranches()"
          [canReadEmployees]="canReadEmployees()"
          (close)="closeDetail()"
          (save)="onSaveDetail($event)"
          (addNote)="onAddNote($event)"
          (requestAddMember)="onRequestAddMember()"
        ></app-lead-detail-modal>
      }

      @if (addMemberVisible()) {
        <app-member-form-modal
          [visible]="addMemberVisible()"
          [editingMember]="null"
          [prefill]="addMemberPrefill()"
          [saving]="addMemberSaving()"
          [branches]="branches()"
          [plans]="plans()"
          [offers]="offers()"
          [employees]="employees()"
          (cancel)="addMemberVisible.set(false)"
          (save)="onSaveMemberFromLead($event)"
        ></app-member-form-modal>
      }
    </div>
  `,
  host: { class: 'flex flex-col flex-1 min-h-0 min-w-0 w-full max-w-full' },
})
export class V2LeadsPageComponent implements OnInit {
  private leadApi = inject(LeadApiService);
  private branchStore = inject(BranchStore);
  private employeeStore = inject(EmployeeStore);
  private authApi = inject(AuthApiService);
  private permissions = inject(PermissionsService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private memberApi = inject(MemberApiService);
  private planApi = inject(PlanApiService);
  private offerApi = inject(OfferApiService);

  @ViewChild('detailModal') detailModal?: LeadDetailModalComponent;

  // Gates every add/edit/create/delete action on this screen — the
  // server re-checks write access on each request regardless
  // (PermissionGuard), this just keeps the UI from offering actions
  // that would 403.
  readonly canWrite = computed(() => this.permissions.canWrite('LEADS'));

  // A staff login with only LEADS permission can't call the Branches or
  // Employees list endpoints (403 — PermissionGuard). These drive
  // whether this screen even tries to, versus falling back to the
  // user's own branch/employee record (from /auth/me, always readable)
  // for the create/detail forms' branch and "assigned to" fields.
  readonly canReadBranches = computed(() => this.permissions.canRead('BRANCHES'));
  readonly canReadEmployees = computed(() => this.permissions.canRead('EMPLOYEES'));

  readonly branches = this.branchStore.activeBranches;
  readonly employees = this.employeeStore.activeEmployees;
  readonly me = signal<MeResponse | null>(null);

  readonly leads = signal<Lead[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly savingNote = signal(false);
  readonly serverError = signal<string | null>(null);

  readonly search = signal('');
  readonly selectedStatuses = signal<LeadStatusFilterGroup[]>(['NEW']);

  // Default selection is ['NEW'] (see selectedStatuses above), so
  // "has filters" / Reset should compare against that default, not
  // against empty — otherwise Reset would show up on every page load.
  readonly hasFilters = computed(() => Boolean(
    this.search().trim() ||
    this.selectedStatuses().length !== 1 ||
    this.selectedStatuses()[0] !== 'NEW'
  ));

  clearFilters(): void {
    this.search.set('');
    this.selectedStatuses.set(['NEW']);
  }

  readonly createModalVisible = signal(false);
  readonly detailLead = signal<Lead | null>(null);

  // "Add Member" from a lead's Conclude->Converted popup — a lightweight
  // prefill (name/phone/branch/source) rather than a full Member record,
  // since this always creates a brand-new member, never edits one.
  readonly plans = signal<Plan[]>([]);
  readonly offers = signal<Offer[]>([]);
  readonly addMemberVisible = signal(false);
  readonly addMemberSaving = signal(false);
  readonly addMemberPrefill = signal<{ name: string; phone: string; branchId: string; source?: string } | null>(null);
  private addMemberLeadId: string | null = null;

  // Falls back to "just my own branch" when the user can't read the
  // Branches list — a single, unchangeable option rather than an empty
  // dropdown.
  readonly branchOptions = computed(() => {
    if (this.canReadBranches()) {
      return this.branches().map((b) => ({ label: b.location, value: b.id }));
    }
    const own = this.me();
    return own?.branch ? [{ label: own.branch.location, value: own.branch.id }] : [];
  });

  // Every active employee, for the "Assigned to" dropdown — a real
  // Employee link, not free text. Falls back to "just myself" when the
  // user can't read the Employees list (e.g. a staff login scoped to
  // LEADS only).
  readonly employeeOptions = computed(() => {
    if (this.canReadEmployees()) {
      return this.employees().map((e) => ({ label: e.name, value: e.id }));
    }
    const own = this.me();
    return own?.employeeId ? [{ label: own.employeeName ?? own.name, value: own.employeeId }] : [];
  });

  readonly defaultBranchId = computed(() => (!this.canReadBranches() ? (this.me()?.branch?.id ?? '') : ''));
  readonly defaultAssignedToEmployeeId = computed(() => this.me()?.employeeId ?? null);

  // Status filter is 3 buckets (New/Converted/Lost — see
  // STATUS_FILTER_GROUPS), not the full 6-value status: New covers
  // New/Contacted/Trial-scheduled/Trial-completed together. Default
  // (nothing picked) shows New only — Converted/Lost require
  // explicitly picking that filter, same as picking any other.
  readonly filteredLeads = computed(() => {
    const term = this.search().trim().toLowerCase();
    const groups = this.selectedStatuses().length > 0 ? this.selectedStatuses() : (['NEW'] as LeadStatusFilterGroup[]);
    const allowedStatuses = new Set(groups.flatMap((g) => STATUS_FILTER_GROUP_STATUSES[g]));
    let leads = this.leads().filter((l) => allowedStatuses.has(l.status));
    if (!term) {
      return leads;
    }
    return leads.filter((lead) =>
      [lead.name, lead.phone, lead.email, lead.source, lead.assignedToEmployee?.name, lead.branch?.location]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(term)),
    );
  });

  ngOnInit(): void {
    this.loadMe();
    this.loadBranches();
    this.loadEmployees();
    this.load();
    // Only needed for the "Add Member" popup flow (Conclude -> Converted)
    // — loaded unconditionally up front rather than lazily on first use,
    // same as the Members page, so the popup never has to wait on a
    // network round-trip once staff say "Yes".
    this.planApi.list().subscribe({ next: p => this.plans.set(p) });
    this.offerApi.list().subscribe({ next: o => this.offers.set(o) });
  }

  /** Always safe to call — unlike Branches/Employees, /auth/me has no
   * permission-matrix gate (it's just your own record). */
  private loadMe(): void {
    this.authApi.me().subscribe({
      next: (me) => this.me.set(me),
      // Non-fatal — worst case, the branch/assigned-to fallback options
      // built from `me()` just stay empty for a user without any of
      // Branches/Employees/a-linked-employee-record.
      error: () => {},
    });
  }

  private loadBranches(): void {
    // Skip the call entirely for a user who can't read Branches — it
    // would just 403 (PermissionGuard). branchOptions() falls back to
    // the user's own branch (from /auth/me) in that case.
    if (!this.canReadBranches()) {
      return;
    }
    this.branchStore.ensureLoaded();
  }

  private loadEmployees(): void {
    if (!this.canReadEmployees()) {
      return;
    }
    this.employeeStore.ensureLoaded();
  }

  load(): void {
    this.loading.set(true);
    this.leadApi.list().subscribe({
      next: (leads) => {
        this.loading.set(false);
        this.leads.set(leads);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Could not load leads.');
      },
    });
  }

  openCreate(): void {
    this.serverError.set(null);
    this.createModalVisible.set(true);
  }

  onCreate(payload: LeadPayload): void {
    this.saving.set(true);
    this.serverError.set(null);
    this.leadApi.create(payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.createModalVisible.set(false);
        this.toast.success('Lead created.');
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        const msg = err?.error?.message ?? 'Could not save lead.';
        this.serverError.set(Array.isArray(msg) ? msg.join(' ') : msg);
        this.toast.error(Array.isArray(msg) ? msg.join(' ') : msg);
      },
    });
  }

  // tab = 0 (Lead Details, default) or 1 (Follow-up History) — the card
  // grid's history icon opens straight into tab 1 via openDetail(lead, 1).
  readonly detailInitialTab = signal(0);

  openDetail(lead: Lead, tab = 0): void {
    this.serverError.set(null);
    this.detailInitialTab.set(tab);
    this.detailLead.set(lead);

    // Re-fetch the full record so the timeline is current even if the
    // card grid's copy is stale (it only carries the last 4 notes).
    this.leadApi.get(lead.id).subscribe({
      next: (fresh) => this.detailLead.set(fresh),
      error: () => this.toast.error('Could not load lead.'),
    });
  }

  closeDetail(): void {
    this.detailLead.set(null);
  }

  onSaveDetail(payload: Partial<LeadPayload>): void {
    const lead = this.detailLead();
    if (!lead) {
      return;
    }
    this.saving.set(true);
    this.serverError.set(null);
    this.leadApi.update(lead.id, payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('Lead updated.');
        this.closeDetail();
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        // Surfaces both the required-comment block and the
        // branch/employee-not-found validation returned by the backend.
        const msg = err?.error?.message ?? 'Could not save lead.';
        this.serverError.set(Array.isArray(msg) ? msg.join(' ') : msg);
        this.toast.error(Array.isArray(msg) ? msg.join(' ') : msg);
      },
    });
  }

  /** Fired by the detail modal instead of its normal save, the moment
   * staff try to conclude a not-yet-converted lead as Converted. Popup
   * decides which of the two paths (described in this component's doc
   * comment) to take; nothing is saved to the lead until one is picked. */
  async onRequestAddMember(): Promise<void> {
    const lead = this.detailLead();
    if (!lead) {
      return;
    }
    const needsMember = await this.confirm.confirm({
      header: 'Convert lead',
      message: 'Does this lead need a member added?',
      acceptLabel: 'Yes, add member',
      rejectLabel: 'No',
    });
    if (!needsMember) {
      this.detailModal?.proceedWithoutMember();
      return;
    }
    this.addMemberLeadId = lead.id;
    this.addMemberPrefill.set({
      name: lead.name,
      phone: lead.phone,
      branchId: lead.branchId,
      source: lead.source ?? undefined,
    });
    this.detailLead.set(null);
    this.addMemberVisible.set(true);
  }

  /** Member form's save — creates the member with leadId attached, so
   * the backend converts this exact lead once it succeeds (see
   * MembersService.create), regardless of whether staff edited the
   * pre-filled name/phone along the way. Cancelling the form instead
   * leaves the lead exactly as it was (addMemberVisible.set(false) in
   * the template's (cancel) binding, nothing sent anywhere). */
  onSaveMemberFromLead(event: { payload: MemberPayload; memberId?: string }): void {
    const leadId = this.addMemberLeadId;
    if (!leadId) {
      return;
    }
    this.addMemberSaving.set(true);
    this.memberApi.create({ ...event.payload, leadId }).subscribe({
      next: () => {
        this.addMemberSaving.set(false);
        this.addMemberVisible.set(false);
        this.addMemberLeadId = null;
        this.toast.success('Member added — lead marked as converted.');
        this.load();
      },
      error: (err) => {
        this.addMemberSaving.set(false);
        const msg = err?.error?.message ?? 'Could not add member.';
        this.toast.error(Array.isArray(msg) ? msg.join(' ') : msg);
      },
    });
  }

  onAddNote(event: { note: string; nextFollowUpAt: Date | null }): void {
    const lead = this.detailLead();
    if (!lead) {
      return;
    }
    this.savingNote.set(true);
    this.leadApi.addActivity(lead.id, event.note, event.nextFollowUpAt ? event.nextFollowUpAt.toISOString() : undefined).subscribe({
      next: () => {
        this.savingNote.set(false);
        this.detailModal?.resetNoteForm();
        // Re-fetch — picks up both the new timeline entry and the
        // lead's nextFollowUpAt if this note updated it.
        this.leadApi.get(lead.id).subscribe((fresh) => this.detailLead.set(fresh));
        this.load();
      },
      error: () => {
        this.savingNote.set(false);
        this.toast.error('Could not add note.');
      },
    });
  }

  async deleteLead(lead: Lead): Promise<void> {
    const ok = await this.confirm.confirm({
      header: 'Delete Lead',
      message: `Permanently delete "${lead.name}"? This cannot be undone.`,
      acceptLabel: 'Delete',
      severity: 'danger',
    });
    if (!ok) {
      return;
    }

    this.leadApi.remove(lead.id).subscribe({
      next: () => {
        this.toast.success('Lead deleted.');
        this.closeDetail();
        this.load();
      },
      error: (err) => {
        const msg = err?.error?.message ?? 'Could not delete lead.';
        this.toast.error(Array.isArray(msg) ? msg.join(' ') : msg);
      },
    });
  }
}
