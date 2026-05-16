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
 * Single source of truth for whether Workflow Theater is currently visible.
 * Owns the toggle state only. Renderer state and snapshot buffers live in
 * dedicated services added in later tasks (T04+).
 */
@Injectable({ providedIn: "root" })
export class TheaterStateService {
  private readonly _enabled$ = new BehaviorSubject<boolean>(false);

  readonly enabled$: Observable<boolean> = this._enabled$.asObservable();

  get enabled(): boolean {
    return this._enabled$.value;
  }

  toggle(): void {
    this._enabled$.next(!this._enabled$.value);
  }

  enable(): void {
    this._enabled$.next(true);
  }

  disable(): void {
    this._enabled$.next(false);
  }
}
