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

import { Component, inject } from "@angular/core";
import { AsyncPipe } from "@angular/common";
import { TheaterStateService } from "../../service/theater/theater-state.service";

/**
 * Floating toggle for Workflow Theater. Visual styling is intentionally
 * placeholder for T03 — final design lands when the rest of the renderer
 * is in (T07+).
 */
@Component({
  selector: "texera-theater-toggle-button",
  imports: [AsyncPipe],
  template: `
    <button
      type="button"
      class="theater-toggle"
      [class.theater-toggle-active]="state.enabled$ | async"
      (click)="state.toggle()"
      title="Toggle Workflow Theater">
      <span class="theater-toggle-label">Theater</span>
    </button>
  `,
  styles: [
    `
      .theater-toggle {
        position: absolute;
        bottom: 16px;
        left: 16px;
        z-index: 30;
        height: 32px;
        padding: 0 14px;
        border-radius: 16px;
        border: 1px solid rgba(0, 0, 0, 0.15);
        background: rgba(255, 255, 255, 0.92);
        color: rgba(0, 0, 0, 0.7);
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
        cursor: pointer;
        transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
      }

      .theater-toggle:hover {
        background: rgba(255, 255, 255, 1);
        border-color: rgba(0, 0, 0, 0.25);
      }

      .theater-toggle-active {
        background: #0b1320;
        color: #5ee5ff;
        border-color: #5ee5ff;
        box-shadow: 0 0 0 1px #5ee5ff, 0 0 12px rgba(94, 229, 255, 0.35);
      }

      .theater-toggle-active:hover {
        background: #0e1830;
      }
    `,
  ],
})
export class TheaterToggleButtonComponent {
  readonly state = inject(TheaterStateService);
}
