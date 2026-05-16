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
import { ParticlePool } from "./renderer/particle-pool";
import { EdgeGeometryCache } from "./renderer/edge-geometry";
import { THEATER_COLORS } from "./renderer/color-roles";

/**
 * T04 tuning constants. Stats-driven rates land in T05 — these are the
 * hard-coded floor used to validate the renderer in isolation.
 */
const PARTICLE_CAPACITY = 1000;
const HARDCODED_SPAWN_RATE = 10; // particles per second per visible edge
const PARTICLE_SPEED = 0.4; // edge fractions per second → ~2.5s to traverse
const PARTICLE_RADIUS = 2.5;
const FADE_IN_MS = 180;

/**
 * Canvas overlay above the JointJS paper. Each frame:
 *   1. Resize canvas to wrapper.
 *   2. Sync canvas CSS transform to paper translate/scale.
 *   3. For each link, accumulate spawn budget; emit particles when ≥ 1.
 *   4. Advance every alive particle by deltaTime.
 *   5. Draw each as a colored dot at its position along its edge.
 *
 * T05 replaces the hard-coded spawn rate with one derived from
 * OperatorStatisticsUpdateEvent.outputPortMetrics deltas.
 */
@Component({
  selector: "texera-theater-overlay",
  templateUrl: "./theater-overlay.component.html",
  styleUrls: ["./theater-overlay.component.scss"],
})
export class TheaterOverlayComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) paper!: joint.dia.Paper;
  @Input({ required: true }) wrapperEl!: HTMLElement;

  @ViewChild("canvasRef", { static: true })
  canvasRef!: ElementRef<HTMLCanvasElement>;

  private rafId: number | null = null;
  private readonly pool = new ParticlePool(PARTICLE_CAPACITY);
  private geometry?: EdgeGeometryCache;
  private readonly spawnAcc = new Map<string, number>();
  private lastFrameMs = 0;
  private resizeListener: (() => void) | null = null;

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

    this.geometry = new EdgeGeometryCache(this.paper);

    const resize = () => {
      const w = this.wrapperEl.offsetWidth;
      const h = this.wrapperEl.offsetHeight;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    };
    resize();
    this.resizeListener = resize;
    window.addEventListener("resize", resize);

    this.lastFrameMs = 0;
    const frame = () => {
      this.tick(canvas, ctx, resize);
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeListener) {
      window.removeEventListener("resize", this.resizeListener);
      this.resizeListener = null;
    }
    this.geometry?.clear();
    this.geometry = undefined;
  }

  private tick(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, resize: () => void): void {
    resize();

    const now = performance.now();
    const dtMs = this.lastFrameMs === 0 ? 16 : Math.min(now - this.lastFrameMs, 64);
    this.lastFrameMs = now;

    // Sync overlay transform to JointJS paper matrix every frame so particles
    // stay anchored to the DAG under pan/zoom (TECH-PLAN §3 fallback).
    const tMat = this.paper.translate();
    const sMat = this.paper.scale();
    canvas.style.transform = `matrix(${sMat.sx}, 0, 0, ${sMat.sy}, ${tMat.tx}, ${tMat.ty})`;

    this.spawnForVisibleEdges(dtMs);
    this.pool.advance(dtMs);
    this.draw(canvas, ctx, now);
  }

  private spawnForVisibleEdges(dtMs: number): void {
    const links = this.paper.model.getLinks();
    const dtSec = dtMs / 1000;
    for (const link of links) {
      const linkId = String(link.id ?? "");
      if (!linkId) continue;
      let acc = (this.spawnAcc.get(linkId) ?? 0) + HARDCODED_SPAWN_RATE * dtSec;
      while (acc >= 1) {
        // T05: pick color via operator role + downstream port; T04 uses cyan.
        if (!this.pool.spawn(linkId, THEATER_COLORS.particleCyan, PARTICLE_SPEED)) {
          // Pool saturated — stop trying for this frame; let advance() free up slots.
          acc = 0;
          break;
        }
        acc -= 1;
      }
      this.spawnAcc.set(linkId, acc);
    }
  }

  private draw(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, nowMs: number): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.geometry) return;

    const particles = this.pool.particles;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.alive) continue;
      const lut = this.geometry.get(p.edgeId, nowMs);
      if (!lut) continue;
      const pt = EdgeGeometryCache.sampleAt(lut, p.t);
      const alpha = p.age < FADE_IN_MS ? p.age / FADE_IN_MS : 1;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, PARTICLE_RADIUS, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
