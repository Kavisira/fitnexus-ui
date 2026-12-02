import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

import {
  AttendanceApiService,
  Holiday,
  BiometricDevice,
  BiometricEnrollment,
  UnmatchedPunch,
  BiometricVendorType,
  PunchPersonType,
  PunchDirection,
  StaffCalendarDay,
  DayDetail,
  AbsentListResult,
} from '../../../../core/attendance/attendance-api.service';
import { ATTENDANCE_STATUS_LABEL, attendanceStatusColor } from '../my-workspace/services/my-workspace.utils';
import { API_BASE_URL } from '../../../../core/config/api.config';
import { BranchStore } from '../../../../core/branches/branch-store.service';
import { EmployeeStore } from '../../../../core/employees/employee-store.service';
import { MemberStore } from '../../../../core/members/member-store.service';
import { ConfirmService } from '../../../../core/confirm/confirm.service';
import { PermissionsService } from '../../../../core/roles/permissions.service';
import { ToastService } from '../../../../core/toast/toast.service';

type AttendanceTab = 'staff' | 'members' | 'absent' | 'devices' | 'holidays';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const LIVE_POLL_MS = 25_000;

function toDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

interface CalendarCell {
  date: Date | null;
  key: string;
}

@Component({
  selector: 'app-v2-attendance-page',
  imports: [
    CommonModule,
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzDatePickerModule,
    NzIconModule,
    NzInputModule,
    NzModalModule,
    NzSelectModule,
    NzTabsModule,
    NzTagModule,
    NzTooltipModule,
  ],
  host: { class: 'flex flex-col flex-1 min-h-0 min-w-0 w-full max-w-full' },
  templateUrl: './attendance-page.component.html',
})
export class V2AttendancePageComponent implements OnInit, OnDestroy {
  private attendanceApi = inject(AttendanceApiService);
  private branchStore = inject(BranchStore);
  private employeeStore = inject(EmployeeStore);
  private memberStore = inject(MemberStore);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private permissions = inject(PermissionsService);

  canWrite = computed(() => this.permissions.canWrite('ATTENDANCE'));

  protected readonly statusLabel = ATTENDANCE_STATUS_LABEL;
  protected readonly statusColor = attendanceStatusColor;

  tabsOrder: AttendanceTab[] = ['staff', 'members', 'absent', 'devices', 'holidays'];
  tabIndex = 0;

  onTabIndexChange(index: number): void {
    this.tabIndex = index;
  }

  private livePollHandle: ReturnType<typeof setInterval> | null = null;

  branches = this.branchStore.branches;
  employees = this.employeeStore.employees;
  members = this.memberStore.allMembers;

  weekdayNames = WEEKDAY_NAMES;
  monthOptions = MONTH_NAMES.map((name, i) => ({ label: name, value: i + 1 }));
  yearOptions = computed(() => {
    const y = new Date().getFullYear();
    return [y - 1, y, y + 1].map((year) => ({ label: String(year), value: year }));
  });

  now = new Date();
  calendarYear = this.now.getFullYear();
  calendarMonth = this.now.getMonth() + 1;
  todayKey = toDateKey(startOfDay(new Date()));

  calendarGrid = computed<CalendarCell[]>(() => {
    const year = this.calendarYear;
    const month = this.calendarMonth;
    const firstOfMonth = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    const leadingBlanks = firstOfMonth.getDay();
    const cells: CalendarCell[] = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push({ date: null, key: `blank-${i}` });
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month - 1, d);
      cells.push({ date, key: toDateKey(date) });
    }
    return cells;
  });

  isCurrentMonth(): boolean {
    return this.calendarYear === this.now.getFullYear() && this.calendarMonth === this.now.getMonth() + 1;
  }

  onPeriodChange(): void {
    this.loadStaffCalendar();
    this.loadMemberCalendar();
  }

  staffCalendarLoading = signal(true);
  staffCalendarByDate = signal<Record<string, StaffCalendarDay>>({});

  loadStaffCalendar(): void {
    this.staffCalendarLoading.set(true);
    this.attendanceApi.staffCalendar(this.calendarYear, this.calendarMonth).subscribe({
      next: (days) => {
        this.staffCalendarLoading.set(false);
        const byDate: Record<string, StaffCalendarDay> = {};
        for (const d of days) byDate[d.date.slice(0, 10)] = d;
        this.staffCalendarByDate.set(byDate);
      },
      error: () => {
        this.staffCalendarLoading.set(false);
        this.toast.error('Could not load the staff calendar.');
      },
    });
  }

  memberCalendarLoading = signal(true);
  memberCalendarByDate = signal<Record<string, number>>({});

  loadMemberCalendar(): void {
    this.memberCalendarLoading.set(true);
    this.attendanceApi.memberCalendar(this.calendarYear, this.calendarMonth).subscribe({
      next: (days) => {
        this.memberCalendarLoading.set(false);
        const byDate: Record<string, number> = {};
        for (const d of days) byDate[d.date.slice(0, 10)] = d.count;
        this.memberCalendarByDate.set(byDate);
      },
      error: () => {
        this.memberCalendarLoading.set(false);
        this.toast.error('Could not load the members calendar.');
      },
    });
  }

  dayDetailVisible = signal(false);
  dayDetailLoading = signal(false);
  dayDetail = signal<DayDetail | null>(null);
  dayDetailMode = signal<'staff' | 'members'>('staff');

  openDayDetail(cell: CalendarCell, mode: 'staff' | 'members'): void {
    if (!cell.date) return;
    this.dayDetailMode.set(mode);
    this.dayDetailVisible.set(true);
    this.dayDetailLoading.set(true);
    this.attendanceApi.dayDetail(cell.key).subscribe({
      next: (detail) => {
        this.dayDetailLoading.set(false);
        this.dayDetail.set(detail);
      },
      error: () => {
        this.dayDetailLoading.set(false);
        this.toast.error('Could not load that day.');
      },
    });
  }

  closeDayDetail(): void {
    this.dayDetailVisible.set(false);
    this.dayDetail.set(null);
  }

  absentDate = signal<Date>(
    (() => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      return startOfDay(yesterday);
    })(),
  );
  absentLoading = signal(true);
  absentResult = signal<AbsentListResult | null>(null);

  disableFutureDates = (d: Date): boolean => startOfDay(d).getTime() > startOfDay(this.now).getTime();

  loadAbsent(): void {
    this.absentLoading.set(true);
    this.attendanceApi.absentList(toDateKey(this.absentDate())).subscribe({
      next: (result) => {
        this.absentLoading.set(false);
        this.absentResult.set(result);
      },
      error: () => {
        this.absentLoading.set(false);
        this.toast.error('Could not load the absentee list.');
      },
    });
  }

  onAbsentDateChange(date: Date): void {
    this.absentDate.set(startOfDay(date));
    this.loadAbsent();
  }

  devicesLoading = signal(true);
  devices = signal<BiometricDevice[]>([]);
  unmatchedPunches = signal<UnmatchedPunch[]>([]);

  vendorOptions: { label: string; value: BiometricVendorType }[] = [
    { label: 'ZKTeco / eSSL / ADMS-compatible device (recommended)', value: 'ADMS_PUSH' },
    { label: 'Generic webhook (custom bridge/app)', value: 'GENERIC_WEBHOOK' },
    { label: 'CSV import only', value: 'CSV_IMPORT' },
  ];

  deviceDialogVisible = signal(false);
  newDeviceName = signal('');
  newDeviceBranchId = signal<string | null>(null);
  newDeviceVendorType = signal<BiometricVendorType>('ADMS_PUSH');
  newDeviceSerial = signal('');
  savingDevice = signal(false);

  apiOrigin = API_BASE_URL.replace(/\/api\/?$/, '');
  webhookBase = `${API_BASE_URL}/attendance/ingest/webhook`;

  loadDevices(): void {
    this.devicesLoading.set(true);
    this.attendanceApi.listDevices().subscribe({
      next: (devices) => {
        this.devicesLoading.set(false);
        this.devices.set(devices);
      },
      error: () => {
        this.devicesLoading.set(false);
        this.toast.error('Could not load devices.');
      },
    });
  }

  loadUnmatched(): void {
    this.attendanceApi.unmatchedPunches().subscribe({
      next: (punches) => this.unmatchedPunches.set(punches),
      error: () => {},
    });
  }

  openDeviceDialog(): void {
    this.newDeviceName.set('');
    this.newDeviceBranchId.set(this.branches()[0]?.id ?? null);
    this.newDeviceVendorType.set('ADMS_PUSH');
    this.newDeviceSerial.set('');
    this.deviceDialogVisible.set(true);
  }

  closeDeviceDialog(): void {
    this.deviceDialogVisible.set(false);
  }

  saveDevice(): void {
    const branchId = this.newDeviceBranchId();
    const name = this.newDeviceName().trim();
    if (!branchId || !name) {
      this.toast.error('Name and branch are required.');
      return;
    }
    if (this.newDeviceVendorType() === 'ADMS_PUSH' && !this.newDeviceSerial().trim()) {
      this.toast.error('Serial number is required for an ADMS push device.');
      return;
    }
    this.savingDevice.set(true);
    this.attendanceApi
      .createDevice({
        branchId,
        name,
        vendorType: this.newDeviceVendorType(),
        serialNumber: this.newDeviceVendorType() === 'ADMS_PUSH' ? this.newDeviceSerial().trim() : undefined,
      })
      .subscribe({
        next: () => {
          this.savingDevice.set(false);
          this.deviceDialogVisible.set(false);
          this.toast.success('Device added.');
          this.loadDevices();
        },
        error: (err) => {
          this.savingDevice.set(false);
          this.toast.error(err?.error?.message ?? 'Could not add the device.');
        },
      });
  }

  async removeDevice(device: BiometricDevice): Promise<void> {
    const ok = await this.confirm.confirm({
      header: 'Remove device',
      message: `Remove "${device.name}"? Any enrollments on it will also be removed.`,
      severity: 'danger',
      acceptLabel: 'Remove',
    });
    if (!ok) return;
    this.attendanceApi.removeDevice(device.id).subscribe({
      next: () => {
        this.toast.success('Device removed.');
        this.loadDevices();
        if (this.enrollmentDeviceId() === device.id) this.closeEnrollments();
      },
      error: () => this.toast.error('Could not remove the device.'),
    });
  }

  rotateKey(device: BiometricDevice): void {
    this.attendanceApi.rotateKey(device.id).subscribe({
      next: () => {
        this.toast.success('API key rotated.');
        this.loadDevices();
      },
      error: () => this.toast.error('Could not rotate the key.'),
    });
  }

  enrollmentDeviceId = signal<string | null>(null);
  enrollments = signal<BiometricEnrollment[]>([]);
  enrollmentsLoading = signal(false);

  newEnrollmentBioId = signal('');
  newEnrollmentPersonType = signal<PunchPersonType>('EMPLOYEE');
  newEnrollmentEmployeeId = signal<string | null>(null);
  newEnrollmentMemberId = signal<string | null>(null);
  savingEnrollment = signal(false);

  personTypeOptions: { label: string; value: PunchPersonType }[] = [
    { label: 'Employee', value: 'EMPLOYEE' },
    { label: 'Member', value: 'MEMBER' },
  ];

  manageEnrollments(device: BiometricDevice): void {
    this.enrollmentDeviceId.set(device.id);
    this.enrollmentsLoading.set(true);
    this.newEnrollmentBioId.set('');
    this.newEnrollmentPersonType.set('EMPLOYEE');
    this.newEnrollmentEmployeeId.set(this.employees()[0]?.id ?? null);
    this.newEnrollmentMemberId.set(this.members()[0]?.id ?? null);
    this.attendanceApi.listEnrollments(device.id).subscribe({
      next: (rows) => {
        this.enrollmentsLoading.set(false);
        this.enrollments.set(rows);
      },
      error: () => {
        this.enrollmentsLoading.set(false);
        this.toast.error('Could not load enrollments.');
      },
    });
  }

  closeEnrollments(): void {
    this.enrollmentDeviceId.set(null);
    this.enrollments.set([]);
  }

  addEnrollment(): void {
    const deviceId = this.enrollmentDeviceId();
    const bioId = this.newEnrollmentBioId().trim();
    if (!deviceId || !bioId) {
      this.toast.error('Biometric ID is required.');
      return;
    }
    const personType = this.newEnrollmentPersonType();
    if (personType === 'EMPLOYEE' && !this.newEnrollmentEmployeeId()) {
      this.toast.error('Select an employee.');
      return;
    }
    if (personType === 'MEMBER' && !this.newEnrollmentMemberId()) {
      this.toast.error('Select a member.');
      return;
    }
    this.savingEnrollment.set(true);
    this.attendanceApi
      .upsertEnrollment(deviceId, {
        biometricUserId: bioId,
        personType,
        employeeId: personType === 'EMPLOYEE' ? this.newEnrollmentEmployeeId()! : undefined,
        memberId: personType === 'MEMBER' ? this.newEnrollmentMemberId()! : undefined,
      })
      .subscribe({
        next: () => {
          this.savingEnrollment.set(false);
          this.toast.success('Enrollment added.');
          this.manageEnrollments({ id: deviceId } as BiometricDevice);
          this.loadUnmatched();
        },
        error: (err) => {
          this.savingEnrollment.set(false);
          this.toast.error(err?.error?.message ?? 'Could not add the enrollment.');
        },
      });
  }

  async removeEnrollment(enrollment: BiometricEnrollment): Promise<void> {
    const deviceId = this.enrollmentDeviceId();
    if (!deviceId) return;
    const ok = await this.confirm.confirm({
      header: 'Remove enrollment',
      message: `Remove this enrollment? Future punches from this biometric ID will go back to "unmatched" until re-enrolled.`,
      severity: 'danger',
      acceptLabel: 'Remove',
    });
    if (!ok) return;
    this.attendanceApi.removeEnrollment(deviceId, enrollment.id).subscribe({
      next: () => {
        this.toast.success('Enrollment removed.');
        this.manageEnrollments({ id: deviceId } as BiometricDevice);
      },
      error: () => this.toast.error('Could not remove the enrollment.'),
    });
  }

  simulatePunchTarget = signal<BiometricEnrollment | null>(null);
  simulatePunchAt = signal<Date | null>(null);
  simulatePunchDirection = signal<PunchDirection>('IN');
  sendingSimulatePunch = signal(false);

  directionOptions: { label: string; value: PunchDirection }[] = [
    { label: 'Check-in', value: 'IN' },
    { label: 'Check-out', value: 'OUT' },
    { label: 'Unknown', value: 'UNKNOWN' },
  ];

  openSimulatePunch(enrollment: BiometricEnrollment): void {
    this.simulatePunchTarget.set(enrollment);
    this.simulatePunchAt.set(new Date());
    this.simulatePunchDirection.set('IN');
  }

  closeSimulatePunch(): void {
    this.simulatePunchTarget.set(null);
  }

  sendSimulatePunch(): void {
    const deviceId = this.enrollmentDeviceId();
    const enrollment = this.simulatePunchTarget();
    if (!deviceId || !enrollment) return;
    const at = this.simulatePunchAt() ?? new Date();
    this.sendingSimulatePunch.set(true);
    this.attendanceApi
      .simulatePunch(deviceId, {
        biometricUserId: enrollment.biometricUserId,
        timestamp: at.toISOString(),
        direction: this.simulatePunchDirection(),
      })
      .subscribe({
        next: () => {
          this.sendingSimulatePunch.set(false);
          this.toast.success('Punch simulated.');
          this.closeSimulatePunch();
          this.loadUnmatched();
        },
        error: (err) => {
          this.sendingSimulatePunch.set(false);
          this.toast.error(err?.error?.message ?? 'Could not simulate the punch.');
        },
      });
  }

  holidaysLoading = signal(true);
  holidays = signal<Holiday[]>([]);
  newHolidayDate = signal<Date | null>(null);
  newHolidayName = signal('');
  savingHoliday = signal(false);

  loadHolidays(): void {
    this.holidaysLoading.set(true);
    this.attendanceApi.listHolidays().subscribe({
      next: (rows) => {
        this.holidaysLoading.set(false);
        this.holidays.set(rows);
      },
      error: () => {
        this.holidaysLoading.set(false);
        this.toast.error('Could not load holidays.');
      },
    });
  }

  addHoliday(): void {
    const date = this.newHolidayDate();
    const name = this.newHolidayName().trim();
    if (!date || !name) {
      this.toast.error('Date and name are required.');
      return;
    }
    this.savingHoliday.set(true);
    this.attendanceApi.createHoliday({ date: toDateKey(date), name }).subscribe({
      next: () => {
        this.savingHoliday.set(false);
        this.newHolidayDate.set(null);
        this.newHolidayName.set('');
        this.toast.success('Holiday added.');
        this.loadHolidays();
      },
      error: () => {
        this.savingHoliday.set(false);
        this.toast.error('Could not add the holiday.');
      },
    });
  }

  async removeHoliday(holiday: Holiday): Promise<void> {
    const ok = await this.confirm.confirm({
      header: 'Remove holiday',
      message: `Remove "${holiday.name}"? Attendance for that day will be re-evaluated the next time it's aggregated.`,
      severity: 'danger',
      acceptLabel: 'Remove',
    });
    if (!ok) return;
    this.attendanceApi.removeHoliday(holiday.id).subscribe({
      next: () => {
        this.toast.success('Holiday removed.');
        this.loadHolidays();
      },
      error: () => this.toast.error('Could not remove the holiday.'),
    });
  }

  ngOnInit(): void {
    this.branchStore.ensureLoaded();
    this.employeeStore.ensureLoaded();
    this.memberStore.loadAll();
    this.loadStaffCalendar();
    this.loadMemberCalendar();
    this.loadAbsent();
    this.loadDevices();
    this.loadUnmatched();
    this.loadHolidays();

    this.livePollHandle = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!this.isCurrentMonth()) return;
      const tab = this.tabsOrder[this.tabIndex];
      if (tab === 'staff') this.loadStaffCalendar();
      if (tab === 'members') this.loadMemberCalendar();
    }, LIVE_POLL_MS);

    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onVisibilityChange = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (!this.isCurrentMonth()) return;
    const tab = this.tabsOrder[this.tabIndex];
    if (tab === 'staff') this.loadStaffCalendar();
    if (tab === 'members') this.loadMemberCalendar();
  };

  ngOnDestroy(): void {
    if (this.livePollHandle) clearInterval(this.livePollHandle);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }
}
