import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTagModule } from 'ng-zorro-antd/tag';

import { PublicFitnessApiService, PublicFitnessPlans } from '../../../core/fitness/public-fitness-api.service';
import { WorkoutPlanExercise } from '../../../core/fitness/fitness-api.service';
import { ExerciseDetailsModalComponent } from '../../../v2/features/auth/members/components/fitness/exercise-details-modal.component';

/** Public, unauthenticated "my plans" page — a member's diet and
 * workout plan in one page with two tabs, reached via a persistent
 * (bookmarkable) token-only link. Members can also log their own
 * completed sets from the Workout tab — one row per target set (so a
 * "3 sets x 10 reps" plan shows 3 separate reps/weight inputs), each
 * logged independently via the single-set endpoint, since actual
 * performance can differ set to set; see
 * FitnessService.logSetAsMember's doc comment on why this stays
 * append-only with no edit/delete here. Each row's draft defaults to
 * the trainer's target so most members can just tap "Log" as-is.
 *
 * Styled to read as a native phone app rather than a desktop page
 * opened on a phone: a sticky top app-bar, pill-style tab switcher
 * instead of a desktop tab strip, a meal timeline for Diet, and a
 * day-chip switcher + compact set-stepper rows for Workout — this is
 * the only screen most members ever see, almost always on a phone
 * via a WhatsApp link, so it's designed mobile-first; the same markup
 * still works fine at desktop width, just narrower than it could be. */
@Component({
  selector: 'app-public-member-plans',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NzButtonModule,
    NzIconModule,
    NzInputNumberModule,
    NzAlertModule,
    NzTagModule,
    NzSpinModule,
    ExerciseDetailsModalComponent,
  ],
  template: `
    <div class="app-shell">
      @if (loading()) {
        <div class="min-h-screen flex items-center justify-center">
          <nz-spin nzSize="large"></nz-spin>
        </div>
      } @else if (errorMessage()) {
        <div class="min-h-screen flex items-center justify-center px-4">
          <div class="w-full max-w-[420px]">
            <nz-alert nzType="error" [nzMessage]="errorMessage()" nzShowIcon class="rounded-xl"></nz-alert>
          </div>
        </div>
      } @else if (plans()) {
        <!-- Sticky app-bar -->
        <div class="app-bar">
          <div class="avatar">{{ plans()!.memberName.charAt(0) }}</div>
          <div class="min-w-0">
            <div class="app-bar-greeting">Hi, {{ firstName() }}</div>
            <div class="app-bar-sub">Your plan</div>
          </div>
        </div>

        <!-- Pill tab switcher -->
        <div class="tab-switcher">
          <button
            type="button"
            class="tab-pill"
            [class.active]="activeTab() === 'diet'"
            (click)="activeTab.set('diet')"
          >
            <span nz-icon nzType="apple"></span>
            Diet
          </button>
          <button
            type="button"
            class="tab-pill"
            [class.active]="activeTab() === 'workout'"
            (click)="activeTab.set('workout')"
          >
            <span nz-icon nzType="thunderbolt"></span>
            Workout
          </button>
        </div>

        <div class="page-body">
          @if (activeTab() === 'diet') {
            @if (plans()!.diet; as diet) {
              <div class="section-card">
                <h3 class="section-title">{{ diet.title }}</h3>
                @if (diet.notes) {
                  <div class="trainer-note">
                    <span nz-icon nzType="info-circle" class="mt-0.5 shrink-0"></span>
                    <span>{{ diet.notes }}</span>
                  </div>
                }
              </div>

              <div class="meal-timeline">
                @for (item of diet.items; track item.mealLabel) {
                  <div class="meal-row">
                    <div class="meal-rail">
                      <div class="meal-dot">{{ item.mealLabel.charAt(0) }}</div>
                      <div class="meal-line"></div>
                    </div>
                    <div class="meal-card">
                      <div class="meal-label">{{ item.mealLabel }}</div>
                      <div class="meal-desc">{{ item.description }}</div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              <div class="empty-state">
                <span nz-icon nzType="coffee" class="empty-icon"></span>
                <div class="empty-title">No diet plan yet</div>
                <div class="empty-sub">Your trainer hasn't assigned one yet. Check back soon.</div>
              </div>
            }
          } @else {
            @if (plans()!.workout; as workout) {
              <div class="section-card">
                <h3 class="section-title">{{ workout.title }}</h3>
                @if (workout.notes) {
                  <div class="trainer-note">
                    <span nz-icon nzType="info-circle" class="mt-0.5 shrink-0"></span>
                    <span>{{ workout.notes }}</span>
                  </div>
                }
              </div>

              @if (groupedExercises().length > 1) {
                <div class="day-scroller">
                  @for (group of groupedExercises(); track group.label; let gi = $index) {
                    <button
                      type="button"
                      class="day-chip"
                      [class.active]="activeDay() === group.label"
                      (click)="activeDay.set(group.label)"
                    >
                      {{ group.label }}
                    </button>
                  }
                </div>
              }

              @for (group of groupedExercises(); track group.label) {
                @if (groupedExercises().length === 1 || activeDay() === group.label) {
                  @for (exercise of group.items; track exercise.id) {
                    <div class="exercise-card">
                      <div class="exercise-head">
                        <div class="exercise-name">{{ exercise.name }}</div>
                        @if (exercise.lastBestWeightKg) {
                          <nz-tag nzColor="success" class="!m-0 !rounded-full">PR {{ exercise.lastBestWeightKg }} kg</nz-tag>
                        }
                      </div>

                      <div class="exercise-meta-row">
                        <div class="exercise-target">
                          {{ exercise.targetSets }} sets &times; {{ exercise.targetReps }} reps
                          @if (exercise.targetWeightKg) {
                            <span> @&nbsp;{{ exercise.targetWeightKg }} kg</span>
                          }
                        </div>
                        <button type="button" class="demo-link" (click)="openDemo(exercise)">
                          <span nz-icon nzType="play-circle"></span>
                          Demo
                        </button>
                      </div>

                      <div class="set-stack">
                        @for (draft of logDrafts[exercise.id]; track $index; let si = $index) {
                          <div class="set-row" [class.done]="logSuccess() === exercise.id + ':' + si">
                            <div class="set-index">{{ si + 1 }}</div>
                            <nz-input-number
                              [(ngModel)]="draft.reps"
                              nzPlaceHolder="Reps"
                              [nzMin]="0"
                              class="set-input"
                            ></nz-input-number>
                            <span class="set-x">&times;</span>
                            <nz-input-number
                              [(ngModel)]="draft.weightKg"
                              nzPlaceHolder="kg"
                              [nzMin]="0"
                              [nzPrecision]="2"
                              class="set-input"
                            ></nz-input-number>
                            <button
                              type="button"
                              class="set-log-btn"
                              [class.logged]="logSuccess() === exercise.id + ':' + si"
                              [disabled]="logging() === exercise.id + ':' + si"
                              (click)="logSet(exercise, si)"
                            >
                              @if (logging() === exercise.id + ':' + si) {
                                <span nz-icon nzType="loading" nzSpin></span>
                              } @else if (logSuccess() === exercise.id + ':' + si) {
                                <span nz-icon nzType="check"></span>
                              } @else {
                                Log
                              }
                            </button>
                          </div>
                        }
                      </div>
                    </div>
                  }
                }
              }
            } @else {
              <div class="empty-state">
                <span nz-icon nzType="thunderbolt" class="empty-icon"></span>
                <div class="empty-title">No workout plan yet</div>
                <div class="empty-sub">Your trainer hasn't assigned one yet. Check back soon.</div>
              </div>
            }
          }
        </div>
      }

      <app-exercise-details-modal
        [visible]="demoModalVisible()"
        (visibleChange)="demoModalVisible.set($event)"
        [exerciseName]="demoExerciseName()"
        [imageUrl]="demoImageUrl()"
        [gender]="plans()?.memberGender ?? null"
      />
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .app-shell {
        min-height: 100vh;
        min-height: 100dvh;
        background: #f3f4f8;
        padding-bottom: max(20px, env(safe-area-inset-bottom));
      }

      /* Sticky app-bar */
      .app-bar {
        position: sticky;
        top: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: max(14px, env(safe-area-inset-top)) 16px 14px;
        background: #ffffffee;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border-bottom: 1px solid rgba(0, 0, 0, 0.06);
      }

      .avatar {
        width: 42px;
        height: 42px;
        border-radius: 999px;
        background: linear-gradient(135deg, #2b59ff, #6c3bf7);
        color: #fff;
        font-weight: 700;
        font-size: 17px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .app-bar-greeting {
        font-size: 15.5px;
        font-weight: 700;
        color: #111827;
        line-height: 1.2;
      }

      .app-bar-sub {
        font-size: 12.5px;
        color: #8b91a1;
        margin-top: 1px;
      }

      /* Pill tab switcher */
      .tab-switcher {
        position: sticky;
        top: 70px;
        z-index: 19;
        display: flex;
        gap: 8px;
        padding: 10px 16px;
        background: #f3f4f8;
      }

      .tab-pill {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 10px 0;
        border-radius: 999px;
        border: none;
        background: #ffffff;
        color: #6b7280;
        font-weight: 600;
        font-size: 14px;
        box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05);
        transition: all 0.15s ease;
      }

      .tab-pill.active {
        background: #111827;
        color: #fff;
        box-shadow: 0 4px 10px rgba(17, 24, 39, 0.25);
      }

      .page-body {
        padding: 4px 16px 32px;
        max-width: 560px;
        margin: 0 auto;
      }

      .section-card {
        padding: 2px 2px 14px;
      }

      .section-title {
        font-size: 17px;
        font-weight: 800;
        color: #111827;
        margin: 4px 0 8px;
      }

      .trainer-note {
        display: flex;
        gap: 8px;
        align-items: flex-start;
        background: #eef2ff;
        color: #4338ca;
        border-radius: 12px;
        padding: 10px 12px;
        font-size: 13px;
        line-height: 1.45;
      }

      /* Diet timeline */
      .meal-timeline {
        display: flex;
        flex-direction: column;
      }

      .meal-row {
        display: flex;
        gap: 12px;
      }

      .meal-rail {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: 36px;
        flex-shrink: 0;
      }

      .meal-dot {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: #e8edff;
        color: #2b59ff;
        font-weight: 800;
        font-size: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .meal-line {
        flex: 1;
        width: 2px;
        background: #e3e6ef;
        margin: 4px 0;
        border-radius: 2px;
      }

      .meal-row:last-child .meal-line {
        display: none;
      }

      .meal-card {
        flex: 1;
        min-width: 0;
        background: #ffffff;
        border-radius: 14px;
        padding: 12px 14px;
        margin-bottom: 14px;
        box-shadow: 0 1px 3px rgba(16, 24, 40, 0.05);
      }

      .meal-label {
        font-weight: 700;
        font-size: 14.5px;
        color: #111827;
      }

      .meal-desc {
        font-size: 13.5px;
        color: #6b7280;
        margin-top: 2px;
        line-height: 1.4;
      }

      /* Workout */
      .day-scroller {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding: 2px 2px 14px;
        scrollbar-width: none;
      }

      .day-scroller::-webkit-scrollbar {
        display: none;
      }

      .day-chip {
        flex-shrink: 0;
        padding: 7px 16px;
        border-radius: 999px;
        border: 1px solid #e3e6ef;
        background: #ffffff;
        color: #4b5563;
        font-weight: 600;
        font-size: 13px;
        white-space: nowrap;
      }

      .day-chip.active {
        background: #2b59ff;
        border-color: #2b59ff;
        color: #fff;
      }

      .exercise-card {
        background: #ffffff;
        border-radius: 16px;
        padding: 14px 14px 12px;
        margin-bottom: 12px;
        box-shadow: 0 1px 3px rgba(16, 24, 40, 0.05);
      }

      .exercise-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .exercise-name {
        font-weight: 700;
        font-size: 15.5px;
        color: #111827;
      }

      .exercise-meta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 3px;
      }

      .exercise-target {
        font-size: 13px;
        color: #6b7280;
      }

      .demo-link {
        display: flex;
        align-items: center;
        gap: 4px;
        border: none;
        background: transparent;
        color: #2b59ff;
        font-size: 13px;
        font-weight: 600;
        padding: 4px 0;
        flex-shrink: 0;
      }

      .set-stack {
        margin-top: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .set-row {
        display: flex;
        align-items: center;
        gap: 8px;
        background: #f6f7fb;
        border-radius: 12px;
        padding: 6px 8px;
        transition: background 0.15s ease;
      }

      .set-row.done {
        background: #ecfdf3;
      }

      .set-index {
        width: 22px;
        height: 22px;
        border-radius: 999px;
        background: #e3e6ef;
        color: #4b5563;
        font-size: 11.5px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .set-row.done .set-index {
        background: #12b76a;
        color: #fff;
      }

      .set-x {
        color: #9ca3af;
        font-size: 13px;
        flex-shrink: 0;
      }

      .set-input {
        flex: 1;
        min-width: 0;
      }

      .set-input ::ng-deep .ant-input-number {
        width: 100%;
        border-radius: 9px;
      }

      .set-log-btn {
        flex-shrink: 0;
        min-width: 52px;
        height: 32px;
        border-radius: 9px;
        border: none;
        background: #111827;
        color: #fff;
        font-weight: 700;
        font-size: 12.5px;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .set-log-btn:disabled {
        opacity: 0.6;
      }

      .set-log-btn.logged {
        background: #12b76a;
      }

      /* Empty state */
      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        padding: 56px 20px;
        color: #6b7280;
      }

      .empty-icon {
        font-size: 36px;
        color: #c7cbd6;
        margin-bottom: 10px;
      }

      .empty-title {
        font-weight: 700;
        font-size: 15px;
        color: #374151;
      }

      .empty-sub {
        font-size: 13px;
        margin-top: 4px;
        max-width: 260px;
      }
    `,
  ],
})
export class PublicMemberPlans implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(PublicFitnessApiService);

  loading = signal(true);
  errorMessage = signal<string | null>(null);
  plans = signal<PublicFitnessPlans | null>(null);

  // Which of the two pill tabs is showing — defaults to Diet, same as
  // the old nz-tabs default (first tab).
  activeTab = signal<'diet' | 'workout'>('diet');

  // Which workout day-chip is selected — set once plans load, to the
  // first non-empty group, so there's never a blank workout tab on
  // first paint while every exercise is tucked under "Day 2" etc.
  activeDay = signal<string>('Unsorted');

  firstName = computed(() => (this.plans()?.memberName ?? '').split(' ')[0] || 'there');

  // Draft values for the "log a set" mini-form — one row per target
  // set, keyed by exercise id, each pre-filled from the exercise's own
  // target so most members can just tap "Log" on each row without
  // re-typing the same reps/weight already assigned to them.
  logDrafts: Record<string, { reps: number | null; weightKg: number | null }[]> = {};
  logging = signal<string | null>(null); // `${exerciseId}:${setNumber}` currently being submitted
  logSuccess = signal<string | null>(null); // `${exerciseId}:${setNumber}` just logged

  private token = '';

  /** Same grouping idea as the trainer dialog's groupedExercises:
   * "Unsorted" first (day === null), then Day 1..Day 7 in order, each
   * group omitted entirely when empty. Read-only here — members can't
   * change day assignment, only the trainer does. */
  groupedExercises = computed(() => {
    const exercises = this.plans()?.workout?.exercises ?? [];
    const dayLabels: { label: string; day: number | null }[] = [
      { label: 'Unsorted', day: null },
      ...Array.from({ length: 7 }, (_, i) => ({ label: `Day ${i + 1}`, day: i + 1 })),
    ];
    return dayLabels
      .map(({ label, day }) => ({ label, day, items: exercises.filter((ex) => (ex.day ?? null) === day) }))
      .filter((group) => group.items.length > 0);
  });

  // Same deterministic filename convention as the trainer-side catalog
  // (ExerciseCatalogService) — kept inline here since this page only
  // ever needs the URL, not the full catalog fetch.
  exerciseImageUrl(name: string): string {
    return '/assets/exercise_images/' + encodeURIComponent(`${name} Exercise Guide.png`);
  }

  // "View demo" popup state — opened on demand instead of always
  // rendering a GIF inline in every row.
  demoModalVisible = signal(false);
  demoExerciseName = signal('');
  demoImageUrl = signal<string | null>(null);

  openDemo(exercise: WorkoutPlanExercise): void {
    this.demoExerciseName.set(exercise.name);
    this.demoImageUrl.set(this.exerciseImageUrl(exercise.name));
    this.demoModalVisible.set(true);
  }

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    if (!this.token) {
      this.errorMessage.set('This link is invalid.');
      this.loading.set(false);
      return;
    }
    this.load();
  }

  private load(): void {
    this.api.getPlans(this.token).subscribe({
      next: (plans) => {
        this.loading.set(false);
        this.plans.set(plans);
        for (const exercise of plans.workout?.exercises ?? []) {
          const setCount = Math.max(1, exercise.targetSets ?? 1);
          this.logDrafts[exercise.id] = Array.from({ length: setCount }, () => ({
            reps: exercise.targetReps,
            weightKg: exercise.targetWeightKg != null ? Number(exercise.targetWeightKg) : null,
          }));
        }
        const firstGroup = this.groupedExercises()[0];
        if (firstGroup) {
          this.activeDay.set(firstGroup.label);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message ?? 'This link is invalid.');
      },
    });
  }

  logSet(exercise: WorkoutPlanExercise, setIndex: number): void {
    const draft = this.logDrafts[exercise.id]?.[setIndex];
    if (draft?.reps == null || draft.weightKg == null) {
      return;
    }
    const key = `${exercise.id}:${setIndex}`;
    this.logging.set(key);
    this.logSuccess.set(null);
    this.api
      .logSet(this.token, {
        workoutPlanExerciseId: exercise.id,
        setNumber: setIndex + 1,
        reps: draft.reps,
        weightKg: draft.weightKg,
      })
      .subscribe({
        next: () => {
          this.logging.set(null);
          this.logSuccess.set(key);
        },
        error: () => {
          this.logging.set(null);
        },
      });
  }
}
