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

import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { WorkflowActionService } from "../workflow-graph/model/workflow-action.service";
import { WorkflowStatusService } from "../workflow-status/workflow-status.service";

/** Server response from POST /api/theater/narrate. */
export interface TheaterNarrationResponse {
  narration: string;
  elapsedMs?: number;
  model?: string;
  error?: string;
}

interface NarrationRequest {
  executionState: string;
  operatorStatistics: Record<
    string,
    {
      operatorState: string;
      aggregatedInputRowCount: number;
      aggregatedOutputRowCount: number;
      numWorkers?: number;
    }
  >;
  dagSummary: Array<{ opId: string; type?: string; downstream?: string[] }>;
}

/**
 * Client for Theater's narration endpoint. Gathers the current workflow
 * snapshot, posts it to the agent service, and returns the model's
 * single-paragraph plain-English narration.
 */
@Injectable({ providedIn: "root" })
export class TheaterNarrationService {
  private readonly http = inject(HttpClient);
  private readonly workflowActionService = inject(WorkflowActionService);
  private readonly statusService = inject(WorkflowStatusService);

  narrate(): Observable<TheaterNarrationResponse> {
    const payload = this.buildPayload();
    return this.http.post<TheaterNarrationResponse>("/api/theater/narrate", payload);
  }

  private buildPayload(): NarrationRequest {
    const stats = this.statusService.getCurrentStatus() ?? {};
    const operators = this.workflowActionService.getTexeraGraph().getAllOperators();

    const dagSummary: Array<{ opId: string; type?: string; downstream?: string[] }> = [];
    const downstreamByOp = new Map<string, string[]>();
    const links = this.workflowActionService.getTexeraGraph().getAllLinks();
    for (const link of links) {
      const list = downstreamByOp.get(link.source.operatorID) ?? [];
      list.push(link.target.operatorID);
      downstreamByOp.set(link.source.operatorID, list);
    }
    for (const op of operators) {
      dagSummary.push({
        opId: op.operatorID,
        type: op.operatorType,
        downstream: downstreamByOp.get(op.operatorID),
      });
    }

    const operatorStatistics: NarrationRequest["operatorStatistics"] = {};
    for (const [opId, s] of Object.entries(stats)) {
      operatorStatistics[opId] = {
        operatorState: s.operatorState ?? "Unknown",
        aggregatedInputRowCount: s.aggregatedInputRowCount ?? 0,
        aggregatedOutputRowCount: s.aggregatedOutputRowCount ?? 0,
        numWorkers: s.numWorkers,
      };
    }

    return {
      executionState: deriveOverallState(operatorStatistics),
      operatorStatistics,
      dagSummary,
    };
  }
}

function deriveOverallState(
  ops: Record<string, { operatorState: string }>
): string {
  const states = Object.values(ops).map(o => o.operatorState);
  if (states.length === 0) return "idle";
  if (states.includes("Running")) return "Running";
  if (states.includes("Paused")) return "Paused";
  if (states.every(s => s === "Completed")) return "Completed";
  return states[0] ?? "idle";
}
