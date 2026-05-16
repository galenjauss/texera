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

import { EdgeGeometryCache } from "./edge-geometry";

/**
 * Draws the bottleneck queue along the last ~10% of each backed-up edge.
 *
 * Per edge with `ratio > MIN_VISIBLE_RATIO`:
 *   • Stroke the tail of the LUT with a thicker line.
 *   • Color ramps blue → orange → red over [0, 1].
 *   • Alpha and line width grow with ratio so a heavily backed-up edge
 *     visibly dominates a lightly backed-up one.
 *   • A soft shadow blur adds a "heat" feel without overpowering particles.
 */
export class QueueRenderer {
  /** Fraction of edge length used for the queue indicator. */
  private static readonly TAIL_FRACTION = 0.18;
  /** Minimum ratio below which we don't draw anything (avoids visual noise). */
  private static readonly MIN_VISIBLE_RATIO = 0.05;

  draw(
    ctx: CanvasRenderingContext2D,
    geometryCache: EdgeGeometryCache,
    queueRatios: ReadonlyMap<string, number>,
    nowMs: number
  ): void {
    if (queueRatios.size === 0) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    queueRatios.forEach((ratio, linkId) => {
      if (!Number.isFinite(ratio) || ratio < QueueRenderer.MIN_VISIBLE_RATIO) return;
      const lut = geometryCache.get(linkId, nowMs);
      if (!lut) return;

      const startIdx = Math.max(0, Math.floor(lut.sampleCount * (1 - QueueRenderer.TAIL_FRACTION)));
      const color = colorForRatio(ratio);

      ctx.strokeStyle = color;
      ctx.lineWidth = 4 + ratio * 6;
      ctx.globalAlpha = 0.35 + 0.55 * ratio;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 + ratio * 12;

      ctx.beginPath();
      ctx.moveTo(lut.xs[startIdx], lut.ys[startIdx]);
      for (let i = startIdx + 1; i < lut.sampleCount; i++) {
        ctx.lineTo(lut.xs[i], lut.ys[i]);
      }
      ctx.stroke();
    });

    ctx.restore();
  }
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const QUEUE_BLUE: Rgb = { r: 60, g: 130, b: 230 };
const QUEUE_AMBER: Rgb = { r: 255, g: 170, b: 50 };
const QUEUE_RED: Rgb = { r: 255, g: 60, b: 50 };

function colorForRatio(ratio: number): string {
  const r = ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
  let c: Rgb;
  if (r < 0.5) {
    c = lerp(QUEUE_BLUE, QUEUE_AMBER, r / 0.5);
  } else {
    c = lerp(QUEUE_AMBER, QUEUE_RED, (r - 0.5) / 0.5);
  }
  return `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
}

function lerp(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}
