import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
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
 * the trainer's target so most members can just tap "Log" as-is. */
@Component({
  selector: 'app-public-member-plans',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NzButtonModule,
    NzIconModule,
    NzTabsModule,
    NzInputNumberModule,
    NzAlertModule,
    NzTagModule,
    NzSpinModule,
    ExerciseDetailsModalComponent,
  ],
  template: `
    <div
      class="h-screen w-full overflow-y-auto flex items-start justify-center px-4 py-8"
      style="background: linear-gradient(180deg, #eef2ff 0%, #f4f6f9 260px);"
    >
      @if (loading()) {
        <div class="w-full min-h-[60vh] flex items-center justify-center">
          <nz-spin nzSize="large"></nz-spin>
        </div>
      } @else if (errorMessage()) {
        <div class="w-full min-h-[60vh] flex items-center justify-center">
          <div class="w-full max-w-[560px]">
            <nz-alert nzType="error" [nzMessage]="errorMessage()" nzShowIcon class="rounded-xl"></nz-alert>
          </div>
        </div>
      } @else if (plans()) {
        <div class="w-full max-w-[720px]">
          <div class="flex items-center gap-3.5 mb-5">
            <div class="w-12 h-12 rounded-full bg-blue-700 text-white flex items-center justify-center font-bold text-lg shrink-0">
              {{ plans()!.memberName.charAt(0) }}
            </div>
            <h2 class="text-xl font-bold m-0 text-gray-900">{{ plans()!.memberName }}'s Plans</h2>
          </div>

          <div class="bg-white rounded-2xl shadow-[0_2px_10px_rgba(0,0,0,0.06)] overflow-hidden">
            <nz-tabs [nzTabBarStyle]="{ margin: '0', padding: '0 20px' }">
              <ng-template #dietTitle><span nz-icon nzType="apple" class="mr-1.5"></span>Diet</ng-template>
              <ng-template #workoutTitle><span nz-icon nzType="thunderbolt" class="mr-1.5"></span>Workout</ng-template>

              <nz-tab [nzTitle]="dietTitle">
                <div class="px-5 py-5">
                  @if (plans()!.diet; as diet) {
                    <h3 class="text-base font-bold m-0 mb-3 text-gray-900">{{ diet.title }}</h3>
                    @if (diet.notes) {
                      <p class="text-sm text-gray-500 mb-3">{{ diet.notes }}</p>
                    }
                    @for (item of diet.items; track item.mealLabel) {
                      <div class="flex gap-4 items-center py-2.5 border-b border-gray-100 last:border-b-0">
                        <div class="w-[34px] h-[34px] rounded-[10px] bg-blue-50 text-blue-700 flex items-center justify-center font-bold shrink-0">
                          {{ item.mealLabel.charAt(0) }}
                        </div>
                        <div>
                          <div class="font-semibold text-gray-900">{{ item.mealLabel }}</div>
                          <div class="text-sm text-gray-500">{{ item.description }}</div>
                        </div>
                      </div>
                    }
                  } @else {
                    <nz-alert nzType="info" nzMessage="No diet plan has been assigned yet." nzShowIcon class="rounded-xl"></nz-alert>
                  }
                </div>
              </nz-tab>

              <nz-tab [nzTitle]="workoutTitle">
                <div class="px-5 py-5">
                  @if (plans()!.workout; as workout) {
                    <h3 class="text-base font-bold m-0 mb-3 text-gray-900">{{ workout.title }}</h3>
                    @if (workout.notes) {
                      <p class="text-sm text-gray-500 mb-3">{{ workout.notes }}</p>
                    }

                    @for (group of groupedExercises(); track group.label) {
                      <div class="mb-2">
                        <h4 class="mt-4 mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-500 first:mt-1">{{ group.label }}</h4>

                        @for (exercise of group.items; track exercise.id) {
                          <div class="py-4 border-b border-gray-100 last:border-b-0">
                            <div class="flex items-center gap-2 flex-wrap mb-2">
                              <span class="font-semibold text-[1.02rem] text-gray-900">{{ exercise.name }}</span>
                              <button nz-button nzType="text" nzSize="small" (click)="openDemo(exercise)">
                                <span nz-icon nzType="video-camera"></span>View demo
                              </button>
                              @if (exercise.lastBestWeightKg) {
                                <nz-tag nzColor="success">PR: {{ exercise.lastBestWeightKg }} kg</nz-tag>
                              }
                            </div>

                            <div class="flex-1 min-w-0">
                              <div class="text-sm text-gray-500 mt-0.5">
                                Target: {{ exercise.targetSets }} sets &times; {{ exercise.targetReps }} reps
                                @if (exercise.targetWeightKg) {
                                  <span> @ {{ exercise.targetWeightKg }} kg</span>
                                }
                              </div>

                              <div class="mt-3 space-y-1.5">
                                @for ( draft of logDrafts[exercise.id]; track $index; let si = $index) {
                                  <div class="flex flex-wrap items-center gap-2">
                                    <span class="text-sm text-gray-500 w-14 shrink-0">Set {{ si + 1 }}</span>
                                    <nz-input-number [(ngModel)]="draft.reps" nzPlaceHolder="Reps" [nzMin]="0" class="!w-24 flex-1 sm:flex-initial"></nz-input-number>
                                    <nz-input-number
                                      [(ngModel)]="draft.weightKg"
                                      nzPlaceHolder="kg"
                                      [nzMin]="0"
                                      [nzPrecision]="2"
                                      class="!w-24 flex-1 sm:flex-initial"
                                    ></nz-input-number>
                                    <button
                                      nz-button
                                      nzType="default"
                                      nzSize="small"
                                      [nzLoading]="logging() === exercise.id + ':' + si"
                                      (click)="logSet(exercise, si)"
                                      class="w-full sm:w-auto order-3 sm:order-none"
                                    >
                                      Log
                                    </button>
                                    @if (logSuccess() === exercise.id + ':' + si) {
                                      <small class="text-green-600 w-full sm:w-auto order-4 sm:order-none">Logged!</small>
                                  }
                                  </div>
                                }
                              </div>
                            </div>
                          </div>
                        }
                      </div>
                    }
                  } @else {
                    <nz-alert nzType="info" nzMessage="No workout plan has been assigned yet." nzShowIcon class="rounded-xl"></nz-alert>
                  }
                </div>
              </nz-tab>
            </nz-tabs>
          </div>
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
})
export class PublicMemberPlans implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(PublicFitnessApiService);

  loading = signal(true);
  errorMessage = signal<string | null>(null);
  plans = signal<PublicFitnessPlans | null>(null);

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
