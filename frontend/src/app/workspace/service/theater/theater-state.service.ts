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

import { Injectable } from "@angular/core";
import { BehaviorSubject, Observable } from "rxjs";

/**
 * Visible state of the particle-click tooltip. Positioned in client (viewport)
 * coordinates so it stays glued to the click position without needing to
 * reapply the paper transform.
 */
export interface TheaterTooltipState {
  readonly clientX: number;
  readonly clientY: number;
  readonly operatorId: string;
  readonly workerId: string | null;
  readonly tuple: ReadonlyArray<string>;
}

/**
 * Currently-selected operator for the Theater side panel (T09).
 */
export interface TheaterSelectedOperator {
  readonly operatorId: string;
}

/**
 * Single source of truth for Theater toggle, tooltip, and side-panel state.
 * Renderer state (particles, snapshots) lives in dedicated services added in
 * later tasks (T10+).
 */
@Injectable({ providedIn: "root" })
export class TheaterStateService {
  private readonly _enabled$ = new BehaviorSubject<boolean>(false);
  private readonly _tooltip$ = new BehaviorSubject<TheaterTooltipState | null>(null);
  private readonly _selectedOperator$ = new BehaviorSubject<TheaterSelectedOperator | null>(null);
  private readonly _snapshotCount$ = new BehaviorSubject<number>(0);
  private readonly _rewindIndex$ = new BehaviorSubject<number | null>(null);
  private readonly _executionCompleted$ = new BehaviorSubject<boolean>(false);

  readonly enabled$: Observable<boolean> = this._enabled$.asObservable();
  readonly tooltip$: Observable<TheaterTooltipState | null> = this._tooltip$.asObservable();
  readonly selectedOperator$: Observable<TheaterSelectedOperator | null> =
    this._selectedOperator$.asObservable();
  readonly snapshotCount$: Observable<number> = this._snapshotCount$.asObservable();
  readonly rewindIndex$: Observable<number | null> = this._rewindIndex$.asObservable();
  readonly executionCompleted$: Observable<boolean> = this._executionCompleted$.asObservable();

  get enabled(): boolean {
    return this._enabled$.value;
  }

  toggle(): void {
    this._enabled$.next(!this._enabled$.value);
    if (!this._enabled$.value) {
      this.resetVisibleState();
    }
  }

  enable(): void {
    this._enabled$.next(true);
  }

  disable(): void {
    this._enabled$.next(false);
    this.resetVisibleState();
  }

  /**
   * Drop every piece of UI-visible Theater state. Called on toggle off /
   * disable so the scrubber, tooltip, and side panel don't briefly flash
   * stale content on re-enable.
   */
  private resetVisibleState(): void {
    this.hideTooltip();
    this.clearSelectedOperator();
    this.clearRewind();
    if (this._snapshotCount$.value !== 0) this._snapshotCount$.next(0);
    if (this._executionCompleted$.value) this._executionCompleted$.next(false);
  }

  showTooltip(state: TheaterTooltipState): void {
    this._tooltip$.next(state);
  }

  hideTooltip(): void {
    if (this._tooltip$.value !== null) {
      this._tooltip$.next(null);
    }
  }

  selectOperator(operatorId: string): void {
    this._selectedOperator$.next({ operatorId });
  }

  clearSelectedOperator(): void {
    if (this._selectedOperator$.value !== null) {
      this._selectedOperator$.next(null);
    }
  }

  // ------------------------------------------------------------- time travel

  get snapshotCount(): number {
    return this._snapshotCount$.value;
  }

  setSnapshotCount(n: number): void {
    if (n !== this._snapshotCount$.value) this._snapshotCount$.next(n);
  }

  get rewindIndex(): number | null {
    return this._rewindIndex$.value;
  }

  setRewindIndex(index: number | null): void {
    if (this._rewindIndex$.value !== index) this._rewindIndex$.next(index);
  }

  clearRewind(): void {
    if (this._rewindIndex$.value !== null) this._rewindIndex$.next(null);
  }

  setExecutionCompleted(completed: boolean): void {
    if (this._executionCompleted$.value !== completed) {
      this._executionCompleted$.next(completed);
    }
  }
}
