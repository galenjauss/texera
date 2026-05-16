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

import * as joint from "jointjs";
import { OperatorState } from "../../../types/execute-workflow.interface";
import { THEATER_COLORS } from "./color-roles";

const GLOW_PADDING = 8;
const GLOW_RADIUS = 6;
const GLOW_LINE_WIDTH = 2;
const GLOW_SHADOW_BLUR = 14;
const PULSE_PERIOD_MS = 2400; // ~one and a half cycles per 4 seconds — readable, not frantic

/**
 * Renders a colored halo around each operator on the Theater canvas. Driven
 * by the operatorState carried in OperatorStatisticsUpdateEvent.
 *
 *   Running   → pulsing cyan
 *   Paused    → solid cyan, lower intensity
 *   Completed → faded gray
 *   anything else → not rendered
 */
export class GlowRenderer {
  draw(
    ctx: CanvasRenderingContext2D,
    paper: joint.dia.Paper,
    statesByOpId: ReadonlyMap<string, OperatorState>,
    nowMs: number
  ): void {
    if (statesByOpId.size === 0) return;
    const pulse = pulseAlpha(nowMs);

    ctx.save();
    statesByOpId.forEach((state, opId) => {
      const visual = visualForState(state, pulse);
      if (!visual) return;
      const element = paper.getModelById(opId);
      if (!element) return;
      const bbox = element.getBBox();
      if (!bbox || !Number.isFinite(bbox.width) || !Number.isFinite(bbox.height)) return;

      ctx.globalAlpha = visual.alpha;
      ctx.strokeStyle = visual.color;
      ctx.lineWidth = GLOW_LINE_WIDTH;
      ctx.shadowColor = visual.color;
      ctx.shadowBlur = visual.shadowBlur;
      strokeRoundedRect(
        ctx,
        bbox.x - GLOW_PADDING,
        bbox.y - GLOW_PADDING,
        bbox.width + 2 * GLOW_PADDING,
        bbox.height + 2 * GLOW_PADDING,
        GLOW_RADIUS
      );
    });
    ctx.restore();
  }
}

interface GlowVisual {
  color: string;
  alpha: number;
  shadowBlur: number;
}

function visualForState(state: OperatorState, pulse: number): GlowVisual | null {
  switch (state) {
    case OperatorState.Running:
      // Pulse range [0.55, 1.0] — always visible, but breathing.
      return {
        color: THEATER_COLORS.glowActive,
        alpha: 0.55 + 0.45 * pulse,
        shadowBlur: GLOW_SHADOW_BLUR,
      };
    case OperatorState.Paused:
    case OperatorState.Pausing:
    case OperatorState.Resuming:
      return {
        color: THEATER_COLORS.glowActive,
        alpha: 0.45,
        shadowBlur: GLOW_SHADOW_BLUR * 0.6,
      };
    case OperatorState.Completed:
      return {
        color: "oklch(70% 0.04 250)",
        alpha: 0.25,
        shadowBlur: 0,
      };
    case OperatorState.Initializing:
    case OperatorState.Ready:
    case OperatorState.Recovering:
    case OperatorState.Uninitialized:
    default:
      return null;
  }
}

/** Returns a value in [0, 1] traversing a sine wave at PULSE_PERIOD_MS. */
function pulseAlpha(nowMs: number): number {
  const phase = (nowMs % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
  return 0.5 * (1 + Math.sin(phase * 2 * Math.PI - Math.PI / 2));
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.stroke();
}
