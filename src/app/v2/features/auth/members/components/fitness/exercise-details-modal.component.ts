import { Component, effect, inject, input, output, signal } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTagModule } from 'ng-zorro-antd/tag';

import { ExerciseCatalogService } from '../../../../../../core/exercises/exercise-catalog.service';
import { CatalogExercise, MUSCLE_GROUP_LABELS, MuscleGroup } from '../../../../../../core/constants/exercise-catalog';
import { ExerciseSprite, SpriteGender } from '../../../../../../shared/exercise-sprite/exercise-sprite';

/**
 * v2 (ng-zorro + Tailwind) "View demo" popup for an exercise — shows
 * the Male/Female start/end sprite animation plus whatever catalog
 * detail exists for the exercise (level/equipment/category as quick
 * facts, primary/secondary muscles, and the dataset's own
 * instructions as the how-to text). The JSON dataset has no separate
 * "benefits" copy, so none is shown here — only what's actually in
 * fitnexus_exercises_final.json.
 *
 * This is the v2 replacement for the old PrimeNG
 * shared/exercise-details-modal (now deleted) — used by both the
 * trainer's Fitness workout editor and the public member plans page
 * (pages/noauth/public-member-plans), which has no auth context of
 * its own and relies on this component having none either.
 *
 * Looks the exercise up by name in ExerciseCatalogService itself
 * (case-insensitive) rather than requiring the caller to pass the
 * full CatalogExercise — callers often only have a plain exercise
 * name + image URL (e.g. a saved WorkoutPlanExercise). A name that
 * isn't in the catalog (freely typed by a trainer, not picked from
 * the autocomplete) just shows the demo animation with no
 * instructions/muscle facts below it.
 */
@Component({
  selector: 'app-exercise-details-modal',
  imports: [NzIconModule, NzModalModule, NzTagModule, ExerciseSprite],
  template: `
    <nz-modal
      [nzVisible]="visible()"
      [nzTitle]="''"
      [nzFooter]="null"
      [nzWidth]="480"
      [nzBodyStyle]="{ 'max-height': 'calc(100vh - 48px)', 'overflow-y': 'auto', padding: '0' }"
      (nzOnCancel)="close()"
    >
      <div *nzModalContent>
        <!-- Header -->
        <div class="flex items-center gap-3 px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <span class="flex items-center justify-center w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-900/30 shrink-0 leading-none">
            <span nz-icon nzType="heart" class="!text-base !leading-none text-blue-600 dark:text-blue-300"></span>
          </span>
          <div class="flex flex-col justify-center min-w-0">
            <h2 class="text-base font-bold m-0 leading-tight text-gray-900 dark:text-white truncate">{{ exerciseName() }}</h2>
            <p class="text-xs m-0 leading-tight text-gray-500 dark:text-gray-400">Exercise demo</p>
          </div>
        </div>

        <div class="px-6 py-4 space-y-4">
          @if (imageUrl()) {
            <app-exercise-sprite [imageUrl]="imageUrl()" [gender]="gender()" [alt]="exerciseName()" class="block max-w-[260px] mx-auto"></app-exercise-sprite>
          }

          @if (details(); as d) {
            @if (d.category || d.level || d.equipment) {
              <div class="flex flex-wrap gap-1.5">
                @if (d.category) { <nz-tag nzColor="blue">{{ d.category }}</nz-tag> }
                @if (d.level) { <nz-tag>{{ d.level }}</nz-tag> }
                @if (d.equipment) { <nz-tag>{{ d.equipment }}</nz-tag> }
              </div>
            }

            @if (d.muscleGroup || d.secondaryMuscles?.length) {
              <section class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-4 space-y-1.5">
                @if (d.muscleGroup) {
                  <div class="text-sm text-gray-700 dark:text-gray-200"><strong class="font-semibold">Primary muscle:</strong> {{ muscleGroupLabel(d.muscleGroup) }}</div>
                }
                @if (d.secondaryMuscles?.length) {
                  <div class="text-sm text-gray-700 dark:text-gray-200"><strong class="font-semibold">Also works:</strong> {{ d.secondaryMuscles!.join(', ') }}</div>
                }
              </section>
            }

            @if (d.instructions?.length) {
              <section class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 shadow-xs p-4">
                <h3 class="text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">How to perform it</h3>
                <ol class="list-decimal pl-5 space-y-1 text-sm text-gray-700 dark:text-gray-200">
                  @for (step of d.instructions; track $index) {
                    <li>{{ step }}</li>
                  }
                </ol>
              </section>
            }
          } @else {
            <p class="text-sm text-gray-500 dark:text-gray-400 text-center py-2">No additional details for this exercise yet.</p>
          }
        </div>
      </div>
    </nz-modal>
  `,
})
export class ExerciseDetailsModalComponent {
  private catalogService = inject(ExerciseCatalogService);

  readonly visible = input(false);
  readonly visibleChange = output<boolean>();
  readonly exerciseName = input('');
  readonly imageUrl = input<string | null>(null);
  readonly gender = input<SpriteGender>(null);

  details = signal<CatalogExercise | null>(null);

  private fullCatalog: CatalogExercise[] = [];

  constructor() {
    effect(() => {
      if (!this.visible()) {
        return;
      }
      // Track exerciseName() too, so switching exercises while reusing
      // the same modal instance re-looks-up.
      const name = this.exerciseName();
      this.details.set(null);
      if (this.fullCatalog.length) {
        this.applyLookup(name);
        return;
      }
      this.catalogService.list().subscribe({
        next: (catalog) => {
          this.fullCatalog = catalog;
          this.applyLookup(name);
        },
      });
    });
  }

  private applyLookup(name: string): void {
    const target = name.trim().toLowerCase();
    this.details.set(this.fullCatalog.find((e) => e.name.trim().toLowerCase() === target) ?? null);
  }

  muscleGroupLabel(muscleGroup: string): string {
    return MUSCLE_GROUP_LABELS[muscleGroup as MuscleGroup] ?? muscleGroup;
  }

  close(): void {
    this.visibleChange.emit(false);
  }
}
