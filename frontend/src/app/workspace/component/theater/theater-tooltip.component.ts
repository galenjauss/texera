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
import { AsyncPipe, NgFor, NgIf } from "@angular/common";
import { TheaterStateService } from "../../service/theater/theater-state.service";

/**
 * Floating tooltip that surfaces a sample tuple when the user clicks a
 * particle. Positioned in client coords so it stays glued to the click site
 * regardless of pan/zoom.
 */
@Component({
  selector: "texera-theater-tooltip",
  imports: [AsyncPipe, NgFor, NgIf],
  template: `
    <ng-container *ngIf="state.tooltip$ | async as tip">
      <div
        class="theater-tooltip"
        [style.left.px]="tip.clientX + 14"
        [style.top.px]="tip.clientY + 14">
        <div class="theater-tooltip-header">
          <span class="theater-tooltip-op">{{ tip.operatorId }}</span>
          <span
            *ngIf="tip.workerId"
            class="theater-tooltip-worker"
            >&middot; {{ tip.workerId }}</span
          >
        </div>
        <div
          *ngIf="tip.tuple.length === 0"
          class="theater-tooltip-empty">
          No sample available — pause execution to inspect.
        </div>
        <ul
          *ngIf="tip.tuple.length > 0"
          class="theater-tooltip-fields">
          <li *ngFor="let value of tip.tuple; index as i; trackBy: trackByIndex">
            <span class="theater-tooltip-field">field {{ i }}</span>
            <span class="theater-tooltip-value">{{ value }}</span>
          </li>
        </ul>
      </div>
    </ng-container>
  `,
  styles: [
    `
      .theater-tooltip {
        position: fixed;
        z-index: 60;
        pointer-events: none;
        min-width: 200px;
        max-width: 360px;
        max-height: 320px;
        overflow-y: auto;
        padding: 10px 12px;
        border-radius: 8px;
        background: rgba(11, 19, 32, 0.95);
        color: #d6f1ff;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
        font-size: 12px;
        line-height: 1.45;
        box-shadow: 0 0 0 1px rgba(94, 229, 255, 0.4), 0 6px 24px rgba(0, 0, 0, 0.45);
      }

      .theater-tooltip-header {
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: #5ee5ff;
        margin-bottom: 6px;
        display: flex;
        gap: 6px;
        align-items: baseline;
      }

      .theater-tooltip-op {
        opacity: 0.9;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 220px;
      }

      .theater-tooltip-worker {
        opacity: 0.55;
        font-weight: 400;
      }

      .theater-tooltip-empty {
        font-style: italic;
        opacity: 0.7;
      }

      .theater-tooltip-fields {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: auto 1fr;
        column-gap: 10px;
        row-gap: 3px;
      }

      .theater-tooltip-fields li {
        display: contents;
      }

      .theater-tooltip-field {
        color: rgba(94, 229, 255, 0.7);
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        white-space: nowrap;
      }

      .theater-tooltip-value {
        color: #f1faff;
        word-break: break-word;
        white-space: pre-wrap;
      }
    `,
  ],
})
export class TheaterTooltipComponent {
  readonly state = inject(TheaterStateService);

  trackByIndex(index: number): number {
    return index;
  }
}
