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

import { OperatorState } from "../../../types/execute-workflow.interface";

/**
 * Frozen snapshot of Theater's visual state at a single stats tick.
 * Stored in the SnapshotBuffer so the scrubber can rewind the glow + queue
 * back to any captured moment without re-running the engine.
 *
 * Particle positions are intentionally not snapshotted — during rewind we
 * pause particle advection and let the existing in-flight particles freeze
 * in place. That's enough to read what was happening at the chosen moment
 * without the cost of cloning the entire pool every tick.
 */
export interface TheaterSnapshot {
  readonly timestampMs: number;
  readonly opStates: ReadonlyMap<string, OperatorState>;
  readonly queueRatios: ReadonlyMap<string, number>;
}

/**
 * Fixed-capacity FIFO of snapshots. Old entries fall off the front when the
 * cap is reached. Push is amortized O(1); array shifts only when the cap is
 * hit, which at 1Hz and capacity 600 happens after 10 minutes.
 */
export class SnapshotBuffer {
  private readonly entries: TheaterSnapshot[] = [];

  constructor(private readonly capacity: number = 600) {}

  push(snap: TheaterSnapshot): void {
    this.entries.push(snap);
    if (this.entries.length > this.capacity) {
      this.entries.shift();
    }
  }

  get size(): number {
    return this.entries.length;
  }

  /** Snapshot at the given index, or null if out of range. */
  at(index: number): TheaterSnapshot | null {
    if (index < 0 || index >= this.entries.length) return null;
    return this.entries[index];
  }

  /** Most recent snapshot, or null if none have been pushed. */
  latest(): TheaterSnapshot | null {
    return this.entries.length === 0 ? null : this.entries[this.entries.length - 1];
  }

  /** First (oldest) snapshot, or null if none. */
  earliest(): TheaterSnapshot | null {
    return this.entries.length === 0 ? null : this.entries[0];
  }

  clear(): void {
    this.entries.length = 0;
  }
}
