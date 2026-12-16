import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzAlertModule } from 'ng-zorro-antd/alert';

import { Branch } from '../../../../../core/branches/branch-api.service';
import { PHONE_PATTERN } from '../../../../../shared/validators/validators';
import { DigitsOnlyDirective } from '../../../../../shared/directives/digits-only.directive';
import { currencySymbol } from '../../../../../core/constants/currencies';
import { ToastService } from '../../../../../core/toast/toast.service';
import {
  Employee,
  EmployeeApiService,
  EmployeeDocument,
  EmployeeDocumentType,
  EmployeeRole,
  EmploymentStatus,
  EMPLOYEE_DOCUMENT_TYPES,
  EMPLOYEE_DOCUMENT_TYPE_LABELS,
  JobTitle,
  SalaryComponent,
  SalaryComponentType,
} from '../../../../../core/employees/employee-api.service';
import { firstValueFrom } from 'rxjs';
import { compressDocumentFile } from '../services/employee-document.utils';
import {
  buildCreateEmployeePayload,
  buildUpdateEmployeePayload,
  calculateNetPay,
  detectCredentialChanges,
  stepForEmployeeControl,
  validateEmployeeStep,
} from '../services/employee-form.utils';

@Component({
  selector: 'app-employee-form-modal',
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule, NzModalModule, NzButtonModule,
    NzIconModule, NzInputModule, NzSelectModule, NzDatePickerModule, NzInputNumberModule,
    NzCheckboxModule, NzAlertModule, DigitsOnlyDirective,
  ],
  templateUrl: './employee-form-modal.component.html',
})
export class EmployeeFormModalComponent implements OnInit {
  private fb = inject(FormBuilder);
  private employeeApi = inject(EmployeeApiService);
  private toast = inject(ToastService);

  readonly visible = input.required<boolean>();
  readonly editingEmployee = input<Employee | null>(null);
  readonly branches = input.required<Branch[]>();
  readonly jobTitles = input.required<JobTitle[]>();
  readonly saving = input<boolean>(false);
  readonly creatingLogin = input<boolean>(false);
  // Set by the page right after a brand-new employee is created, so
  // this same modal instance (remounted with editingEmployee now
  // pointing at that new employee) lands straight on the Documents
  // step instead of back at Personal — documents can only ever be
  // uploaded once a real employeeId exists, so this is the earliest
  // point they become available for a new hire.
  readonly initialStep = input<number>(0);

  readonly cancel = output<void>();
  readonly save = output<{ payload: unknown; isEdit: boolean; employeeId?: string; credentialChanges?: string[] }>();
  readonly generateLogin = output<Employee>();

  // Documents only ever appear once an employee actually exists on the
  // server (uploads need a real employeeId) — a brand-new, not-yet-saved
  // employee just gets the two steps it always had, same as before this
  // feature existed.
  readonly wizardSteps = computed(() => this.editingEmployee()
    ? [{ label: 'Personal' }, { label: 'Salary' }, { label: 'Documents' }]
    : [{ label: 'Personal' }, { label: 'Salary' }]);
  readonly wizardStep = signal(0);

  readonly documentTypes = EMPLOYEE_DOCUMENT_TYPES;
  readonly documentTypeLabels = EMPLOYEE_DOCUMENT_TYPE_LABELS;
  readonly documents = signal<EmployeeDocument[]>([]);
  readonly documentsLoading = signal(false);
  readonly docsSaving = signal(false);
  readonly savingType = signal<EmployeeDocumentType | null>(null);
  readonly pendingDocType = signal<EmployeeDocumentType | null>(null);

  // Nothing here touches the server on its own — picking a file just
  // stages it (and removing/replacing just marks intent) until "Save
  // Documents" is clicked, so staff can freely add/remove/change their
  // mind as many times as they like first, same spirit as the Salary
  // Components list above. Keyed by document type since there's only
  // ever one file per type.
  readonly pendingFiles = signal<Partial<Record<EmployeeDocumentType, File>>>({});
  readonly pendingDeletes = signal<Set<EmployeeDocumentType>>(new Set());
  readonly hasPendingDocChanges = computed(() => Object.keys(this.pendingFiles()).length > 0 || this.pendingDeletes().size > 0);

  // Types with no active document and nothing staged — what the "Add
  // document" row's type dropdown offers, so the same type can't be
  // staged twice (changing an already-active type goes through that
  // row's own Replace/Remove instead of a second "Add" row).
  readonly availableDocumentTypes = computed(() => {
    const docs = this.documents();
    const pending = this.pendingFiles();
    const deletes = this.pendingDeletes();
    return this.documentTypes.filter(t => {
      const hasExisting = docs.some(d => d.type === t) && !deletes.has(t);
      return !hasExisting && !pending[t];
    });
  });

  // One row per type that currently has something to show — an active
  // saved document, and/or a staged file, and/or a staged delete.
  readonly documentRows = computed(() => {
    const docs = this.documents();
    const pending = this.pendingFiles();
    const deletes = this.pendingDeletes();
    return this.documentTypes
      .map(type => ({
        type,
        existing: docs.find(d => d.type === type) ?? null,
        pendingFile: pending[type] ?? null,
        pendingDelete: deletes.has(type),
      }))
      .filter(row => row.existing || row.pendingFile);
  });
  readonly errorMessage = signal<string | null>(null);
  readonly components = signal<SalaryComponent[]>([]);

  readonly form: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE_PATTERN)]],
    email: ['', [Validators.email]],
    branchId: ['', [Validators.required]],
    role: ['OTHER' as EmployeeRole, [Validators.required]],
    designation: [''],
    status: ['ACTIVE' as EmploymentStatus],
    joinDate: [new Date(), [Validators.required]],
    dateOfBirth: [null as Date | null, [Validators.required]],
    basicPay: [null as number | null],
    createLogin: [false],
  });

  /** nzDisabledDate for the Date of Birth picker — a person can't be
   * born in the future, so this blocks everything after today (today
   * itself stays selectable). Bound directly as a plain method
   * reference rather than a closure/computed, since nz-date-picker
   * just needs a (Date) => boolean and re-evaluating "today" on every
   * open is exactly what's wanted here, not something to memoize. */
  isFutureDate = (date: Date): boolean => {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    return date.getTime() > endOfToday.getTime();
  };

  private readonly branchId = toSignal(this.form.get('branchId')!.valueChanges, { initialValue: '' as string });
  readonly currency = computed(() => currencySymbol(this.branches().find((b) => b.id === this.branchId())?.currency));
  readonly netPayPreview = computed(() => calculateNetPay(this.form.get('basicPay')?.value, this.components()));
  // Roughly 4 component rows fit the list's max-h-64 before it needs to
  // scroll — shown as a bottom fade cue rather than relying on the
  // browser/OS actually rendering a visible scrollbar (macOS and some
  // browsers hide scrollbars entirely until the user interacts, which
  // was the whole problem this is working around).
  readonly hasMoreComponents = computed(() => this.components().length > 4);

  ngOnInit(): void {
    const emp = this.editingEmployee();
    this.wizardStep.set(this.initialStep());
    this.errorMessage.set(null);
    this.documents.set([]);
    this.pendingDocType.set(null);
    if (emp) {
      this.documentsLoading.set(true);
      this.employeeApi.listDocuments(emp.id).subscribe({
        next: docs => { this.documents.set(docs); this.documentsLoading.set(false); },
        error: () => this.documentsLoading.set(false),
      });
    }
    if (emp) {
      this.form.reset({
        name: emp.name, phone: emp.phone, email: emp.email || '', branchId: emp.branchId,
        role: emp.role, designation: emp.designation ?? '', status: emp.status, joinDate: new Date(emp.joinDate),
        dateOfBirth: emp.dateOfBirth ? new Date(emp.dateOfBirth) : null,
        basicPay: emp.basicPay != null ? Number(emp.basicPay) : null, createLogin: false,
      });
      // Backend rows predating the flat-amount feature have no `mode` —
      // treat those as PERCENT (the original, only behavior).
      this.components.set((emp.salaryComponents ?? []).map(c => ({ ...c, mode: c.mode ?? 'PERCENT' })));
    } else {
      this.form.reset({
        name: '', phone: '', email: '', branchId: this.branches().length === 1 ? this.branches()[0].id : '',
        role: 'OTHER', designation: '', status: 'ACTIVE', joinDate: new Date(), dateOfBirth: null, basicPay: null, createLogin: false,
      });
      this.components.set([]);
    }
  }

  canJumpToStep(i: number): boolean { return Boolean(this.editingEmployee()) || i <= this.wizardStep(); }
  goToStep(i: number): void { if (this.canJumpToStep(i)) { this.errorMessage.set(null); this.wizardStep.set(i); } }

  addComponent(): void { this.components.update(l => [...l, { name: '', type: 'EARNING', mode: 'PERCENT', percent: 0, amount: 0 }]); }
  removeComponent(i: number): void { this.components.update(l => l.filter((_, idx) => idx !== i)); }
  updateComponent(i: number, f: 'name' | 'type' | 'mode' | 'percent' | 'amount', v: unknown): void {
    this.components.update(l => l.map((item, idx) => idx !== i ? item : {
      ...item,
      [f]: f === 'percent' || f === 'amount' ? Number(v || 0)
        : f === 'type' ? v as SalaryComponentType
        : f === 'mode' ? v as 'PERCENT' | 'FLAT'
        : String(v || ''),
    }));
  }

  nextStep(): void {
    this.errorMessage.set(null);
    const err = validateEmployeeStep(this.wizardStep(), this.form, Boolean(this.editingEmployee()));
    if (err) { this.errorMessage.set(err); return; }
    this.wizardStep.update(s => Math.min(this.wizardSteps().length - 1, s + 1));
  }

  /** Just stages the file locally — nothing is sent to the server until
   * "Save Documents" is clicked (see saveDocumentChanges). Used both by
   * the "Add document" row (a type with nothing active yet) and by an
   * existing row's "Replace" action (a type that already has a saved
   * document) — either way it's the same staging step. */
  onDocumentFileSelected(type: EmployeeDocumentType, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) {
      this.toast.error('Only JPG, PNG, or PDF files are accepted.');
      return;
    }
    this.pendingFiles.update(m => ({ ...m, [type]: file }));
    // A fresh upload supersedes any earlier "remove this" staged for the
    // same type — picking a replacement obviously means keep it, not
    // keep-it-then-delete-it.
    this.pendingDeletes.update(s => { const next = new Set(s); next.delete(type); return next; });
    this.pendingDocType.set(null);
  }

  /** Un-stages a file picked in error — purely local, the server was
   * never touched for it in the first place. */
  clearPendingFile(type: EmployeeDocumentType): void {
    this.pendingFiles.update(m => { const next = { ...m }; delete next[type]; return next; });
  }

  /** Stages removal of an already-saved document — reversible via
   * undoPendingDelete until Save Documents actually commits it. */
  markForDelete(type: EmployeeDocumentType): void {
    this.pendingDeletes.update(s => new Set(s).add(type));
  }

  undoPendingDelete(type: EmployeeDocumentType): void {
    this.pendingDeletes.update(s => { const next = new Set(s); next.delete(type); return next; });
  }

  downloadDocument(doc: EmployeeDocument): void {
    const emp = this.editingEmployee();
    if (!emp) return;
    this.employeeApi.downloadDocument(emp.id, doc.id).subscribe({
      next: (blob) => {
        // Never a bucket URL (see EmployeesController.getDocumentFile) —
        // a short-lived local object URL built from the fetched bytes,
        // opened in a new tab so images/PDFs preview directly and the
        // person can still save from there if they want a copy.
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.toast.error('Could not open document.'),
    });
  }

  /** The actual commit — every staged file upload and every staged
   * delete happens here, in one go, only once staff click "Save
   * Documents". A type with both a staged file AND a staged delete
   * (picked a replacement, then also hit remove, in either order) keeps
   * the upload and drops the delete for that type — uploading it is
   * obviously "keep", so that always wins. */
  async saveDocumentChanges(): Promise<void> {
    const emp = this.editingEmployee();
    if (!emp) return;
    this.docsSaving.set(true);
    const files = this.pendingFiles();
    const deletes = this.pendingDeletes();
    try {
      for (const type of this.documentTypes) {
        const file = files[type];
        if (!file) continue;
        this.savingType.set(type);
        const dataUrl = await compressDocumentFile(file);
        const doc = await firstValueFrom(this.employeeApi.uploadDocument(emp.id, type, dataUrl, file.name));
        this.documents.update(list => [...list.filter(d => d.type !== type), doc]);
      }
      for (const type of this.documentTypes) {
        if (!deletes.has(type) || files[type]) continue;
        const existing = this.documents().find(d => d.type === type);
        if (!existing) continue;
        this.savingType.set(type);
        await firstValueFrom(this.employeeApi.removeDocument(emp.id, existing.id));
        this.documents.update(list => list.filter(d => d.id !== existing.id));
      }
      this.pendingFiles.set({});
      this.pendingDeletes.set(new Set());
      this.toast.success('Documents saved.');
    } catch (err) {
      const message = (err as { error?: { message?: string } })?.error?.message ?? (err as Error)?.message ?? 'Could not save documents.';
      this.toast.error(message);
    } finally {
      this.docsSaving.set(false);
      this.savingType.set(null);
    }
  }

  prevStep(): void { this.errorMessage.set(null); this.wizardStep.update(s => Math.max(0, s - 1)); }

  /** One common Save for the whole modal — if there are staged document
   * changes (add/replace/delete) they're committed first via the same
   * batch saveDocumentChanges() used to, so staff never have to hit a
   * separate "Save Documents" action. Any failure there is already
   * toasted inside saveDocumentChanges itself; the employee details save
   * still proceeds either way since the two are independent updates. */
  async submit(): Promise<void> {
    this.errorMessage.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const first = Object.keys(this.form.controls).find(k => this.form.get(k)?.invalid);
      this.wizardStep.set(first ? stepForEmployeeControl(first) : 0);
      this.errorMessage.set('Please fill all required fields correctly.');
      return;
    }
    if (this.hasPendingDocChanges()) {
      await this.saveDocumentChanges();
    }
    const emp = this.editingEmployee();
    const payload = emp ? buildUpdateEmployeePayload(this.form, this.components()) : buildCreateEmployeePayload(this.form, this.components());
    const credentialChanges = emp ? detectCredentialChanges(emp, this.form) : [];
    this.save.emit({ payload, isEdit: Boolean(emp), employeeId: emp?.id, credentialChanges });
  }
}
