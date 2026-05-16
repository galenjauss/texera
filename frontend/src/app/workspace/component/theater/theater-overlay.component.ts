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

import { AfterViewInit, Component, ElementRef, Input, OnDestroy, ViewChild } from "@angular/core";
import * as joint from "jointjs";

/**
 * Canvas overlay that sits above the JointJS paper and renders Theater visuals.
 *
 * T03 scope: own the canvas, sync its CSS transform to paper translate/scale
 * every frame, and draw a single placeholder probe dot so the user can confirm
 * the overlay is alive.
 *
 * T04+ will replace the probe with real particle rendering driven by
 * OperatorStatisticsUpdateEvent.
 */
@Component({
  selector: "texera-theater-overlay",
  templateUrl: "./theater-overlay.component.html",
  styleUrls: ["./theater-overlay.component.scss"],
})
export class TheaterOverlayComponent implements AfterViewInit, OnDestroy {
  /** The JointJS paper owned by WorkflowEditorComponent. */
  @Input({ required: true }) paper!: joint.dia.Paper;

  /**
   * The editor wrapper element (#workflow-editor-wrapper). Used to size the
   * canvas to its viewport.
   */
  @Input({ required: true }) wrapperEl!: HTMLElement;

  @ViewChild("canvasRef", { static: true })
  canvasRef!: ElementRef<HTMLCanvasElement>;

  private rafId: number | null = null;

  ngAfterViewInit(): void {
    this.startLoop();
  }

  ngOnDestroy(): void {
    this.stopLoop();
  }

  private startLoop(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas || !this.paper || !this.wrapperEl) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const w = this.wrapperEl.offsetWidth;
      const h = this.wrapperEl.offsetHeight;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    };
    resize();

    const frame = () => {
      resize();

      // Sync the overlay's CSS transform to the JointJS paper matrix so
      // anything drawn in paper-local coordinates stays glued to the DAG.
      const t = this.paper.translate();
      const s = this.paper.scale();
      canvas.style.transform = `matrix(${s.sx}, 0, 0, ${s.sy}, ${t.tx}, ${t.ty})`;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // T03 placeholder: a single static probe dot at paper-local (200, 200).
      // It pans and zooms with the DAG. Replaced in T04 by real particle rendering.
      ctx.fillStyle = "#ff3355";
      ctx.beginPath();
      ctx.arc(200, 200, 6, 0, 2 * Math.PI);
      ctx.fill();

      this.rafId = requestAnimationFrame(frame);
    };

    this.rafId = requestAnimationFrame(frame);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
