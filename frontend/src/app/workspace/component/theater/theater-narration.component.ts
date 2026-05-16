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

import { Component, DestroyRef, inject } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NgIf } from "@angular/common";
import { TheaterNarrationService } from "../../service/theater/theater-narration.service";

/**
 * Floating "What's happening?" narration card. The optional accent in Theater —
 * the agent reads the same live snapshot the renderer uses and reports it in
 * plain English. Useful for screen recordings / accessibility / quick triage.
 */
@Component({
  selector: "texera-theater-narration",
  imports: [NgIf],
  template: `
    <div class="narration-root">
      <button
        type="button"
        class="narration-btn"
        [class.busy]="loading"
        (click)="onClick()"
        title="Ask the agent to narrate what's happening">
        <span
          *ngIf="!loading"
          class="narration-icon">✦</span>
        <span
          *ngIf="loading"
          class="narration-icon spin">◌</span>
        <span>{{ loading ? "Narrating…" : "What's happening?" }}</span>
      </button>
      <div
        *ngIf="narration"
        class="narration-card">
        <div class="narration-text">{{ narration }}</div>
        <button
          type="button"
          class="narration-close"
          (click)="dismiss()"
          title="Dismiss">
          ×
        </button>
      </div>
      <div
        *ngIf="error"
        class="narration-error">
        {{ error }}
      </div>
    </div>
  `,
  styles: [
    `
      .narration-root {
        position: absolute;
        top: 16px;
        right: 16px;
        z-index: 30;
        max-width: 360px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: none;
      }

      .narration-btn {
        align-self: flex-end;
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        height: 32px;
        padding: 0 14px;
        border-radius: 16px;
        border: 1px solid rgba(94, 229, 255, 0.45);
        background: rgba(11, 19, 32, 0.92);
        color: #5ee5ff;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        cursor: pointer;
        transition: background 120ms ease;

        &:hover {
          background: rgba(11, 19, 32, 1);
          border-color: #5ee5ff;
        }

        &.busy {
          cursor: progress;
        }
      }

      .narration-icon {
        display: inline-block;

        &.spin {
          animation: theater-narration-spin 1s linear infinite;
        }
      }

      @keyframes theater-narration-spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      .narration-card {
        pointer-events: auto;
        position: relative;
        padding: 12px 32px 12px 14px;
        border-radius: 10px;
        background: rgba(11, 19, 32, 0.96);
        color: #d6f1ff;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
        font-size: 12px;
        line-height: 1.55;
        box-shadow: 0 0 0 1px rgba(94, 229, 255, 0.3), 0 8px 24px rgba(0, 0, 0, 0.35);
      }

      .narration-text {
        white-space: pre-wrap;
      }

      .narration-close {
        position: absolute;
        top: 4px;
        right: 6px;
        background: transparent;
        border: none;
        color: rgba(214, 241, 255, 0.55);
        font-size: 16px;
        line-height: 1;
        cursor: pointer;
        padding: 4px 6px;
        border-radius: 4px;

        &:hover {
          color: #f1faff;
          background: rgba(255, 255, 255, 0.08);
        }
      }

      .narration-error {
        pointer-events: auto;
        padding: 8px 12px;
        border-radius: 8px;
        background: rgba(60, 0, 0, 0.65);
        color: #ffb0b0;
        font-size: 11px;
        line-height: 1.4;
      }
    `,
  ],
})
export class TheaterNarrationComponent {
  private readonly narrationService = inject(TheaterNarrationService);
  private readonly destroyRef = inject(DestroyRef);

  loading = false;
  narration: string | null = null;
  error: string | null = null;

  onClick(): void {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    this.narrationService
      .narrate()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          this.loading = false;
          if (response.error) {
            this.error = response.error;
          } else {
            this.narration = response.narration;
          }
        },
        error: err => {
          this.loading = false;
          // Surface the server's error body (e.g., LiteLLM auth message)
          // rather than Angular's generic "Http failure response" wrapper.
          this.error =
            err?.error?.error ?? err?.error?.message ?? err?.message ?? "Narration request failed.";
        },
      });
  }

  dismiss(): void {
    this.narration = null;
    this.error = null;
  }
}
