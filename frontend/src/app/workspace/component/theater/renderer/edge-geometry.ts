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

/**
 * Look-up table of N points sampled uniformly along a JointJS link's
 * connection path. Particles sample positions by linear interpolation between
 * the two nearest LUT entries — orders of magnitude cheaper than calling
 * `path.pointAt(t)` per particle per frame.
 */
export interface EdgeLUT {
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly length: number;
  readonly sampleCount: number;
}

/**
 * Resolves and caches per-edge LUTs. Cached entries expire after `ttlMs` so
 * link reroutes (operator drag, port change) are picked up without an
 * explicit invalidation call from the host component.
 */
export class EdgeGeometryCache {
  private readonly cache = new Map<string, EdgeLUT>();
  private readonly cachedAtMs = new Map<string, number>();
  /** Negative cache: timestamp of last failed recompute per link. */
  private readonly failedAtMs = new Map<string, number>();

  constructor(
    private readonly paper: joint.dia.Paper,
    private readonly sampleCount: number = 64,
    private readonly ttlMs: number = 500,
    /**
     * Negative-cache TTL. After a failed recompute (no view yet, empty
     * path, link deleted), suppress further attempts for this many ms
     * so the rAF loop doesn't churn every frame.
     */
    private readonly negativeTtlMs: number = 100
  ) {}

  /**
   * Returns a fresh LUT for the given linkId. Returns null when the view
   * isn't available yet or the connection path is empty.
   */
  get(linkId: string, nowMs: number): EdgeLUT | null {
    const cachedAt = this.cachedAtMs.get(linkId) ?? -Infinity;
    if (nowMs - cachedAt < this.ttlMs) {
      const lut = this.cache.get(linkId);
      if (lut) return lut;
    }
    const failedAt = this.failedAtMs.get(linkId) ?? -Infinity;
    if (nowMs - failedAt < this.negativeTtlMs) return null;
    return this.recompute(linkId, nowMs);
  }

  invalidate(linkId: string): void {
    this.cache.delete(linkId);
    this.cachedAtMs.delete(linkId);
    this.failedAtMs.delete(linkId);
  }

  clear(): void {
    this.cache.clear();
    this.cachedAtMs.clear();
    this.failedAtMs.clear();
  }

  /**
   * Linearly interpolate a point on the LUT for the given normalized t.
   * Caller is responsible for clamping t to [0, 1].
   */
  static sampleAt(lut: EdgeLUT, t: number): { x: number; y: number } {
    const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
    const f = clamped * (lut.sampleCount - 1);
    const i = Math.floor(f);
    const frac = f - i;
    const j = i + 1 < lut.sampleCount ? i + 1 : i;
    return {
      x: lut.xs[i] + (lut.xs[j] - lut.xs[i]) * frac,
      y: lut.ys[i] + (lut.ys[j] - lut.ys[i]) * frac,
    };
  }

  private recompute(linkId: string, nowMs: number): EdgeLUT | null {
    const view = this.paper.findViewByModel(linkId) as joint.dia.LinkView | undefined;
    if (!view) {
      this.invalidate(linkId);
      this.failedAtMs.set(linkId, nowMs);
      return null;
    }
    try {
      const path = view.getConnection();
      if (!path) {
        this.failedAtMs.set(linkId, nowMs);
        return null;
      }
      const length = path.length();
      if (!Number.isFinite(length) || length <= 0) {
        this.failedAtMs.set(linkId, nowMs);
        return null;
      }

      const sampleCount = this.sampleCount;
      const xs = new Float32Array(sampleCount);
      const ys = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        const t = sampleCount === 1 ? 0 : i / (sampleCount - 1);
        const pt = path.pointAt(t);
        if (!pt) {
          this.failedAtMs.set(linkId, nowMs);
          return null;
        }
        xs[i] = pt.x;
        ys[i] = pt.y;
      }
      const lut: EdgeLUT = { xs, ys, length, sampleCount };
      this.cache.set(linkId, lut);
      this.cachedAtMs.set(linkId, nowMs);
      this.failedAtMs.delete(linkId);
      return lut;
    } catch {
      this.failedAtMs.set(linkId, nowMs);
      return null;
    }
  }
}
