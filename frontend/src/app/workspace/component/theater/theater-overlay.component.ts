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
import { Subscription } from "rxjs";
import * as joint from "jointjs";
import { ParticlePool } from "./renderer/particle-pool";
import { EdgeGeometryCache } from "./renderer/edge-geometry";
import { GlowRenderer } from "./renderer/glow-renderer";
import { QueueRenderer } from "./renderer/queue-renderer";
import { THEATER_COLORS } from "./renderer/color-roles";
import { WorkflowStatusService } from "../../service/workflow-status/workflow-status.service";
import { WorkflowWebsocketService } from "../../service/workflow-websocket/workflow-websocket.service";
import { TheaterStateService } from "../../service/theater/theater-state.service";
import { OperatorCurrentTuples, WorkerTuples } from "../../types/workflow-websocket.interface";
import { ExecutionState, OperatorState, OperatorStatistics } from "../../types/execute-workflow.interface";
import { SnapshotBuffer, TheaterSnapshot } from "./time-travel/snapshot-buffer";

const PARTICLE_CAPACITY = 1000;
const PARTICLE_SPEED = 0.4; // edge fractions per second → ~2.5s end to end
const PARTICLE_RADIUS = 2.5;
const FADE_IN_MS = 180;

/**
 * Convert rows-since-last-tick into particles-per-second. Stats arrive ~1Hz,
 * so a delta of 100 rows produces 1 particle/sec. Capped at MAX_RATE to keep
 * the canvas readable.
 */
const RATE_PER_ROW = 0.01;
const MAX_RATE = 30;

/**
 * Exponential smoothing toward the most recently computed target rate. The
 * coefficient is per second — a value of 3 means 95% convergence in ~1s.
 */
const RATE_SMOOTHING = 3;

/**
 * Bottleneck queue tuning. QUEUE_CAP is the visual saturation point
 * (arbitrary units — "how much pile-up before color reads red"). Decay
 * drains a queue back to zero once upstream stops out-pacing the operator.
 */
const QUEUE_CAP = 5000;
const QUEUE_DECAY_PER_SEC = 600;

interface PortStream {
  /** Cumulative row count last seen for this link's source port. */
  prevCount: number;
  /** Most recent target spawn rate in particles/sec, computed on stats tick. */
  targetRate: number;
  /** Smoothed rate the rAF loop actually spawns at. */
  currentRate: number;
  /** Spawn-budget accumulator carried between frames. */
  acc: number;
  /** Last seen aggregatedOutputRowCount on the link's target operator. */
  prevTargetOutput: number;
  /** Bottleneck queue depth in arbitrary units, clamped [0, QUEUE_CAP]. */
  queueDepth: number;
}

/**
 * Canvas overlay above the JointJS paper. Each frame:
 *   1. Resize canvas to wrapper.
 *   2. Sync canvas CSS transform to paper translate/scale.
 *   3. Smooth per-edge rate toward its stats-derived target.
 *   4. Accumulate spawn budget per edge; emit particles when ≥ 1.
 *   5. Advance every alive particle by deltaTime.
 *   6. Draw each as a colored dot along its edge.
 *
 * Target rates are recomputed on every OperatorStatisticsUpdateEvent
 * (~1Hz) from per-port row-count deltas. The visualization is therefore
 * decorative — proportional to real throughput, not 1:1.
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
  private readonly streams = new Map<string, PortStream>();
  private readonly opStates = new Map<string, OperatorState>();
  private readonly glow = new GlowRenderer();
  private readonly queue = new QueueRenderer();
  private lastStatsMs = 0;
  private lastFrameMs = 0;
  private resizeListener: (() => void) | null = null;
  private statusSub?: Subscription;
  private tuplesSub?: Subscription;
  private readonly latestTuples = new Map<string, OperatorCurrentTuples>();
  private clickListener: ((e: MouseEvent) => void) | null = null;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;
  private readonly snapshots = new SnapshotBuffer(600);
  private rewindSub?: Subscription;
  private currentRewindIndex: number | null = null;
  private execStateSub?: Subscription;

  constructor(
    private readonly statusService: WorkflowStatusService,
    private readonly websocketService: WorkflowWebsocketService,
    private readonly theaterState: TheaterStateService
  ) {}

  ngAfterViewInit(): void {
    this.startLoop();
    this.statusSub = this.statusService.getStatusUpdateStream().subscribe(stats => {
      this.handleStatsUpdate(stats);
    });
    this.tuplesSub = this.websocketService
      .subscribeToEvent("OperatorCurrentTuplesUpdateEvent")
      .subscribe(event => {
        if (event && event.operatorID) {
          this.latestTuples.set(event.operatorID, event);
        }
      });
    this.execStateSub = this.websocketService
      .subscribeToEvent("WorkflowStateEvent")
      .subscribe(event => {
        this.theaterState.setExecutionCompleted(event.state === ExecutionState.Completed);
        if (event.state === ExecutionState.Initializing || event.state === ExecutionState.Running) {
          // Fresh run — drop stale snapshots so the scrubber tracks this execution.
          this.snapshots.clear();
          this.theaterState.setSnapshotCount(0);
          this.theaterState.clearRewind();
        }
      });
    this.rewindSub = this.theaterState.rewindIndex$.subscribe(idx => {
      this.currentRewindIndex = idx;
    });
    this.attachInteraction();
  }

  ngOnDestroy(): void {
    this.statusSub?.unsubscribe();
    this.statusSub = undefined;
    this.tuplesSub?.unsubscribe();
    this.tuplesSub = undefined;
    this.execStateSub?.unsubscribe();
    this.execStateSub = undefined;
    this.rewindSub?.unsubscribe();
    this.rewindSub = undefined;
    this.detachInteraction();
    this.stopLoop();
  }

  // -------------------------------------------------------------- interaction

  /**
   * Attach a wrapper-level click listener that hit-tests against the active
   * particle set. The canvas itself keeps pointer-events: none, so clicks on
   * empty space still reach JointJS — only direct particle hits steal the
   * gesture for the Theater tooltip.
   */
  private attachInteraction(): void {
    if (!this.wrapperEl) return;

    this.clickListener = (e: MouseEvent) => this.handleWrapperClick(e);
    this.wrapperEl.addEventListener("click", this.clickListener);

    this.keyListener = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        this.theaterState.hideTooltip();
        this.theaterState.clearSelectedOperator();
      }
    };
    document.addEventListener("keydown", this.keyListener);

    // Operator clicks open the Theater side panel (T09).
    this.paper.on("element:pointerclick", this.handleElementClick);
  }

  private detachInteraction(): void {
    if (this.clickListener && this.wrapperEl) {
      this.wrapperEl.removeEventListener("click", this.clickListener);
    }
    this.clickListener = null;
    if (this.keyListener) {
      document.removeEventListener("keydown", this.keyListener);
    }
    this.keyListener = null;
    if (this.paper) {
      this.paper.off("element:pointerclick", this.handleElementClick);
    }
    this.latestTuples.clear();
  }

  private readonly handleElementClick = (elementView: joint.dia.ElementView): void => {
    const id = elementView?.model?.id;
    if (id == null) return;
    this.theaterState.selectOperator(String(id));
  };

  private handleWrapperClick(event: MouseEvent): void {
    if (!this.geometry) return;
    const hit = this.hitTestParticle(event.clientX, event.clientY);
    if (!hit) {
      this.theaterState.hideTooltip();
      return;
    }
    const sourceOpId = this.resolveSourceOperator(hit.edgeId);
    if (!sourceOpId) {
      this.theaterState.hideTooltip();
      return;
    }
    const sample = this.pickSampleTuple(sourceOpId);
    this.theaterState.showTooltip({
      clientX: event.clientX,
      clientY: event.clientY,
      operatorId: sourceOpId,
      workerId: sample?.workerID ?? null,
      tuple: sample?.tuple ?? [],
    });
  }

  /** Find the alive particle whose current screen position is closest to (cx, cy). */
  private hitTestParticle(cx: number, cy: number): { edgeId: string } | null {
    if (!this.geometry) return null;
    const nowMs = performance.now();
    const radiusPx = 12;
    const radiusSq = radiusPx * radiusPx;
    let bestSq = radiusSq;
    let best: { edgeId: string } | null = null;
    const particles = this.pool.particles;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.alive) continue;
      const lut = this.geometry.get(p.edgeId, nowMs);
      if (!lut) continue;
      const local = EdgeGeometryCache.sampleAt(lut, p.t);
      const client = this.paper.localToClientPoint(local);
      const dx = client.x - cx;
      const dy = client.y - cy;
      const dsq = dx * dx + dy * dy;
      if (dsq < bestSq) {
        bestSq = dsq;
        best = { edgeId: p.edgeId };
      }
    }
    return best;
  }

  private resolveSourceOperator(linkId: string): string | null {
    const cell = this.paper.model.getCell(linkId) as joint.dia.Link | undefined;
    const sourceId = cell?.attributes?.source?.id;
    return sourceId != null ? String(sourceId) : null;
  }

  private pickSampleTuple(opId: string): WorkerTuples | null {
    const op = this.latestTuples.get(opId);
    if (!op || op.tuples.length === 0) return null;
    const idx = Math.floor(Math.random() * op.tuples.length);
    return op.tuples[idx];
  }

  // ------------------------------------------------------------- stats wiring

  /**
   * Recompute target spawn rates whenever a new OperatorStatisticsUpdateEvent
   * arrives. Walks every visible link, looks up its source operator's
   * outputPortMetrics, and converts the per-tick row delta to a per-second
   * particle rate. The rAF loop reads these targets and smooths toward them.
   */
  private handleStatsUpdate(stats: Record<string, OperatorStatistics>): void {
    // Track operator state so the glow renderer can pulse on Running
    // operators and fade on Completed ones.
    this.opStates.clear();
    for (const opId of Object.keys(stats)) {
      this.opStates.set(opId, stats[opId].operatorState);
    }

    const nowMs = performance.now();
    const dtSec = this.lastStatsMs === 0 ? 0 : Math.max(0, (nowMs - this.lastStatsMs) / 1000);
    this.lastStatsMs = nowMs;

    const links = this.paper.model.getLinks();
    for (const link of links) {
      const linkId = String(link.id ?? "");
      if (!linkId) continue;

      const sourceOpId = String(link.attributes.source?.id ?? "");
      const sourcePort = String(link.attributes.source?.port ?? "");
      const targetOpId = String(link.attributes.target?.id ?? "");
      if (!sourceOpId || !sourcePort) continue;

      const opStats = stats[sourceOpId];
      const stream = this.getOrCreateStream(linkId);

      if (!opStats || opStats.operatorState === OperatorState.Uninitialized) {
        // Reset on (re-)initialization so a new run doesn't inherit deltas
        // from the previous one.
        stream.prevCount = 0;
        stream.targetRate = 0;
        stream.prevTargetOutput = 0;
        stream.queueDepth = 0;
        continue;
      }

      // ---- Per-edge particle spawn rate.
      const portKey = extractPortKey(sourcePort);
      const currentCount = opStats.outputPortMetrics?.[portKey] ?? 0;
      if (currentCount < stream.prevCount) {
        // Counter shrinking = workflow reset — rebase to the new baseline.
        stream.prevCount = currentCount;
        stream.targetRate = 0;
        stream.queueDepth = 0;
        stream.prevTargetOutput = 0;
        continue;
      }
      const delta = Math.max(0, currentCount - stream.prevCount);
      stream.prevCount = currentCount;
      stream.targetRate = Math.min(MAX_RATE, delta * RATE_PER_ROW);

      // ---- Bottleneck queue depth.
      // Per-edge arrival rate (rows out of source per second) vs the target
      // operator's overall processing rate (aggregatedOutputRowCount delta
      // per second). When arrivals exceed processing, the edge accumulates
      // queue depth; otherwise depth decays at QUEUE_DECAY_PER_SEC.
      const targetStats = targetOpId ? stats[targetOpId] : undefined;
      if (targetStats && dtSec > 0) {
        const currentTargetOut = targetStats.aggregatedOutputRowCount ?? 0;
        if (currentTargetOut < stream.prevTargetOutput) {
          stream.prevTargetOutput = currentTargetOut;
          stream.queueDepth = 0;
        } else {
          const arrivalsPerSec = delta / dtSec;
          const targetOutDelta = Math.max(0, currentTargetOut - stream.prevTargetOutput);
          const targetOutPerSec = targetOutDelta / dtSec;
          const gap = Math.max(0, arrivalsPerSec - targetOutPerSec);
          const next = stream.queueDepth + gap * dtSec - QUEUE_DECAY_PER_SEC * dtSec;
          stream.queueDepth = Math.max(0, Math.min(QUEUE_CAP, next));
          stream.prevTargetOutput = currentTargetOut;
        }
      } else if (!targetStats && dtSec > 0) {
        stream.queueDepth = Math.max(0, stream.queueDepth - QUEUE_DECAY_PER_SEC * dtSec);
      }
    }

    // Push a snapshot so the scrubber can rewind to this moment. Particle
    // positions are intentionally not captured — advection freezes during
    // rewind so the existing in-flight particles read as paused.
    const snapQueueRatios = new Map<string, number>();
    this.streams.forEach((stream, linkId) => {
      if (stream.queueDepth > 0) snapQueueRatios.set(linkId, stream.queueDepth / QUEUE_CAP);
    });
    const snap: TheaterSnapshot = {
      timestampMs: nowMs,
      opStates: new Map(this.opStates),
      queueRatios: snapQueueRatios,
    };
    this.snapshots.push(snap);
    this.theaterState.setSnapshotCount(this.snapshots.size);
  }

  private getOrCreateStream(linkId: string): PortStream {
    let s = this.streams.get(linkId);
    if (!s) {
      s = {
        prevCount: 0,
        targetRate: 0,
        currentRate: 0,
        acc: 0,
        prevTargetOutput: 0,
        queueDepth: 0,
      };
      this.streams.set(linkId, s);
    }
    return s;
  }

  // -------------------------------------------------------------- render loop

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
    this.streams.clear();
    this.opStates.clear();
    this.lastStatsMs = 0;
  }

  private tick(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, resize: () => void): void {
    resize();

    const now = performance.now();
    const dtMs = this.lastFrameMs === 0 ? 16 : Math.min(now - this.lastFrameMs, 64);
    this.lastFrameMs = now;

    // Sync overlay transform to JointJS paper matrix every frame so particles
    // stay anchored to the DAG under pan/zoom.
    const tMat = this.paper.translate();
    const sMat = this.paper.scale();
    canvas.style.transform = `matrix(${sMat.sx}, 0, 0, ${sMat.sy}, ${tMat.tx}, ${tMat.ty})`;

    if (this.currentRewindIndex === null) {
      // Live mode — normal particle simulation.
      this.spawnForVisibleEdges(dtMs);
      this.pool.advance(dtMs);
    }
    // Rewind mode — particles freeze in place. draw() will use the snapshot
    // at currentRewindIndex for operator glow and queue ratios.
    this.draw(canvas, ctx, now);
  }

  private spawnForVisibleEdges(dtMs: number): void {
    const links = this.paper.model.getLinks();
    const dtSec = dtMs / 1000;
    const smoothFactor = 1 - Math.exp(-RATE_SMOOTHING * dtSec);
    for (const link of links) {
      const linkId = String(link.id ?? "");
      if (!linkId) continue;
      const stream = this.getOrCreateStream(linkId);

      stream.currentRate += (stream.targetRate - stream.currentRate) * smoothFactor;
      if (stream.currentRate <= 0) continue;

      stream.acc += stream.currentRate * dtSec;
      while (stream.acc >= 1) {
        // T06+ replaces this single color with an operator-role-based palette.
        if (!this.pool.spawn(linkId, THEATER_COLORS.particleCyan, PARTICLE_SPEED)) {
          stream.acc = 0;
          break;
        }
        stream.acc -= 1;
      }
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

    // Pick op states + queue ratios: live from the in-memory state, or from
    // a captured snapshot if the user is scrubbing.
    const rewind = this.currentRewindIndex;
    const snap = rewind !== null ? this.snapshots.at(rewind) : null;
    const opStates = snap ? snap.opStates : this.opStates;
    let queueRatios: ReadonlyMap<string, number>;
    if (snap) {
      queueRatios = snap.queueRatios;
    } else {
      const live = new Map<string, number>();
      this.streams.forEach((stream, linkId) => {
        if (stream.queueDepth > 0) live.set(linkId, stream.queueDepth / QUEUE_CAP);
      });
      queueRatios = live;
    }

    // Operator glow rendered on top of particles so highlighted operators
    // remain visible even when their input edge is dense with particles.
    this.glow.draw(ctx, this.paper, opStates, nowMs);

    // Bottleneck queue indicator at the tail of each backed-up edge.
    this.queue.draw(ctx, this.geometry, queueRatios, nowMs);
  }
}

/**
 * Texera port IDs are formatted `<group>-<index>` (e.g. `output-0`). The
 * operator-statistics map is keyed by the numeric suffix only. See
 * `joint-ui.service.ts` for the same transform on the operator side.
 */
function extractPortKey(portId: string): string {
  const dash = portId.indexOf("-");
  return dash >= 0 ? portId.slice(dash + 1) : portId;
}
