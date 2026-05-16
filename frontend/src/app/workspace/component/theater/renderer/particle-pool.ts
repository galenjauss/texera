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

/**
 * Pre-allocated particle pool with a free-index list.
 *
 * Pool size is fixed at construction time so the rAF loop never allocates.
 * `advance` updates positions and auto-releases particles whose normalized
 * progress along their edge has reached 1.
 */

export interface Particle {
  alive: boolean;
  edgeId: string;
  /** Normalized position along the edge, 0..1. */
  t: number;
  /** Edge fractions per second. e.g. 0.4 means traverse in ~2.5s. */
  speed: number;
  color: string;
  /** Milliseconds since spawn — used for fade-in. */
  age: number;
}

export class ParticlePool {
  readonly particles: Particle[];
  private freeList: number[];

  constructor(capacity: number) {
    this.particles = new Array(capacity);
    this.freeList = [];
    for (let i = capacity - 1; i >= 0; i--) {
      this.particles[i] = {
        alive: false,
        edgeId: "",
        t: 0,
        speed: 0,
        color: "",
        age: 0,
      };
      this.freeList.push(i);
    }
  }

  get capacity(): number {
    return this.particles.length;
  }

  get aliveCount(): number {
    return this.particles.length - this.freeList.length;
  }

  /**
   * Acquire a slot from the free list and initialize it. Returns null when the
   * pool is saturated — caller drops the spawn rather than blocking.
   */
  spawn(edgeId: string, color: string, speed: number): Particle | null {
    const idx = this.freeList.pop();
    if (idx === undefined) return null;
    const p = this.particles[idx];
    p.alive = true;
    p.edgeId = edgeId;
    p.t = 0;
    p.speed = speed;
    p.color = color;
    p.age = 0;
    return p;
  }

  /**
   * Advance every alive particle by dtMs. Particles whose `t` reaches 1 are
   * released back to the free list automatically.
   */
  advance(dtMs: number): void {
    const dtSec = dtMs / 1000;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.alive) continue;
      p.t += p.speed * dtSec;
      p.age += dtMs;
      if (p.t >= 1) {
        p.alive = false;
        this.freeList.push(i);
      }
    }
  }

  /**
   * Drop all particles attached to a removed edge so they don't render
   * forever. Cheap O(n) scan; only called on graph mutations, not per-frame.
   */
  releaseEdge(edgeId: string): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.alive && p.edgeId === edgeId) {
        p.alive = false;
        this.freeList.push(i);
      }
    }
  }
}
