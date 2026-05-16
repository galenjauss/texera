/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from "@angular/core";
import { AsyncPipe, NgIf } from "@angular/common";
import { Subscription, combineLatest } from "rxjs";
import { TheaterStateService } from "../../service/theater/theater-state.service";

/**
 * Bottom-of-canvas time-travel scrubber. Surface for Theater's IcedTea nod
 * (Zuozhi Wang, VLDB 2025).
 *
 * Mode A (this implementation): rewinds the visual state by replaying
 * captured snapshots into the renderer. No engine calls. Cheap,
 * deterministic, demo-safe.
 *
 * Mode B (deep replay): the "Replay from here" button visible only after
 * Completed. Clicking it would call
 * ExecuteWorkflowService.executeWorkflowWithReplay with the chosen
 * interaction. For the hackathon demo the button is visible (signals we
 * know the underlying IcedTea primitive exists) but is wired as a TODO.
 */
@Component({
  selector: "texera-theater-scrubber",
  imports: [AsyncPipe, NgIf],
  templateUrl: "./theater-scrubber.component.html",
  styleUrls: ["./theater-scrubber.component.scss"],
})
export class TheaterScrubberComponent implements OnInit, OnDestroy {
  readonly state = inject(TheaterStateService);
  private readonly cdr = inject(ChangeDetectorRef);

  snapshotCount = 0;
  rewindIndex: number | null = null;
  executionCompleted = false;

  private sub?: Subscription;

  ngOnInit(): void {
    this.sub = combineLatest([
      this.state.snapshotCount$,
      this.state.rewindIndex$,
      this.state.executionCompleted$,
    ]).subscribe(([count, idx, completed]) => {
      this.snapshotCount = count;
      this.rewindIndex = idx;
      this.executionCompleted = completed;
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  /** Slider max — one less than the snapshot count, floor 0. */
  get sliderMax(): number {
    return Math.max(0, this.snapshotCount - 1);
  }

  /** Slider value — current rewind index, or "latest" when in live mode. */
  get sliderValue(): number {
    return this.rewindIndex ?? this.sliderMax;
  }

  get isRewinding(): boolean {
    return this.rewindIndex !== null;
  }

  get isReady(): boolean {
    return this.snapshotCount > 1;
  }

  onSliderInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    const value = parseInt(target.value, 10);
    if (Number.isNaN(value)) return;
    if (value >= this.sliderMax) {
      this.state.clearRewind();
    } else {
      this.state.setRewindIndex(value);
    }
  }

  returnToLive(): void {
    this.state.clearRewind();
  }

  /** Deep replay button stub — see component-level doc. */
  onDeepReplay(): void {
    // Intentionally unimplemented. The button exists to signal that
    // Texera's IcedTea checkpointing + executeWorkflowWithReplay are
    // available. Production wiring is out of hackathon scope.
    // eslint-disable-next-line no-console
    console.info(
      "[Theater] Deep replay would invoke ExecuteWorkflowService." +
        "executeWorkflowWithReplay({ eid, interaction }) — IcedTea path."
    );
  }
}
