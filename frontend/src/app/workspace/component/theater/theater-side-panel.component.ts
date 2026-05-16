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

import { AfterViewInit, ChangeDetectorRef, Component, OnDestroy, inject } from "@angular/core";
import { AsyncPipe, DecimalPipe, NgFor, NgIf } from "@angular/common";
import { Subscription } from "rxjs";
import { TheaterStateService } from "../../service/theater/theater-state.service";
import { WorkflowActionService } from "../../service/workflow-graph/model/workflow-action.service";
import { WorkflowStatusService } from "../../service/workflow-status/workflow-status.service";
import { WorkflowWebsocketService } from "../../service/workflow-websocket/workflow-websocket.service";
import { OperatorState, OperatorStatistics } from "../../types/execute-workflow.interface";

/**
 * Theater side panel. When the user clicks an operator while Theater is on,
 * slides in from the right and renders:
 *   - operator id / type / state / worker count
 *   - per-port input + output row counts
 *   - if the operator carries Python (or any user-editable code), the source
 *     with line numbers and a highlighted "current line" parsed from Pdb
 *     console output (the same signal UDON's debugger uses)
 *   - the latest sample tuple if a paused execution has shipped one
 *
 * This is Theater's UDON nod — Yicong Huang's SIGMOD 2024 paper. We don't
 * reimplement the debugger; we surface its signals in a watchable panel.
 */
@Component({
  selector: "texera-theater-side-panel",
  imports: [AsyncPipe, DecimalPipe, NgFor, NgIf],
  templateUrl: "./theater-side-panel.component.html",
  styleUrls: ["./theater-side-panel.component.scss"],
})
export class TheaterSidePanelComponent implements AfterViewInit, OnDestroy {
  readonly state = inject(TheaterStateService);
  private readonly workflowActionService = inject(WorkflowActionService);
  private readonly statusService = inject(WorkflowStatusService);
  private readonly websocketService = inject(WorkflowWebsocketService);
  private readonly cdr = inject(ChangeDetectorRef);

  operatorId: string | null = null;
  operatorType: string = "";
  customDisplayName: string = "";
  stats: OperatorStatistics | null = null;
  code: string | null = null;
  codeLines: string[] = [];
  currentLine: number | null = null;

  private selectedSub?: Subscription;
  private statusSub?: Subscription;
  private consoleSub?: Subscription;

  ngAfterViewInit(): void {
    this.selectedSub = this.state.selectedOperator$.subscribe(sel => {
      if (!sel) {
        this.operatorId = null;
        this.stats = null;
        this.code = null;
        this.codeLines = [];
        this.currentLine = null;
        this.operatorType = "";
        this.customDisplayName = "";
        this.cdr.markForCheck();
        return;
      }
      this.operatorId = sel.operatorId;
      this.loadOperatorMetadata(sel.operatorId);
      this.cdr.markForCheck();
    });

    this.statusSub = this.statusService.getStatusUpdateStream().subscribe(map => {
      if (!this.operatorId) return;
      this.stats = map[this.operatorId] ?? null;
      this.cdr.markForCheck();
    });

    this.consoleSub = this.websocketService
      .subscribeToEvent("ConsoleUpdateEvent")
      .subscribe(event => {
        if (!this.operatorId || event.operatorId !== this.operatorId) return;
        for (const msg of event.messages) {
          if (msg.source !== "(Pdb)" || msg.msgType?.name !== "DEBUGGER") continue;
          const m = msg.title.match(/^\s*>\s.*\((\d+)\)/);
          if (m) {
            this.currentLine = parseInt(m[1], 10);
            this.cdr.markForCheck();
          }
        }
      });
  }

  ngOnDestroy(): void {
    this.selectedSub?.unsubscribe();
    this.statusSub?.unsubscribe();
    this.consoleSub?.unsubscribe();
  }

  close(): void {
    this.state.clearSelectedOperator();
  }

  /** Friendly state label for the header. */
  stateLabel(): string {
    if (!this.stats) return "idle";
    return this.stats.operatorState ?? "idle";
  }

  /** Decorative class for the state pill. */
  stateClass(): string {
    if (!this.stats) return "state-idle";
    switch (this.stats.operatorState) {
      case OperatorState.Running:
        return "state-running";
      case OperatorState.Paused:
      case OperatorState.Pausing:
      case OperatorState.Resuming:
        return "state-paused";
      case OperatorState.Completed:
        return "state-completed";
      default:
        return "state-idle";
    }
  }

  inputPortEntries(): Array<{ key: string; count: number }> {
    if (!this.stats?.inputPortMetrics) return [];
    return Object.entries(this.stats.inputPortMetrics).map(([key, count]) => ({ key, count }));
  }

  outputPortEntries(): Array<{ key: string; count: number }> {
    if (!this.stats?.outputPortMetrics) return [];
    return Object.entries(this.stats.outputPortMetrics).map(([key, count]) => ({ key, count }));
  }

  private loadOperatorMetadata(opId: string): void {
    try {
      const op = this.workflowActionService.getTexeraGraph().getOperator(opId);
      if (!op) return;
      this.operatorType = op.operatorType ?? "";
      this.customDisplayName = op.customDisplayName ?? "";
      const rawCode = op.operatorProperties?.["code"];
      if (typeof rawCode === "string" && rawCode.length > 0) {
        this.code = rawCode;
        this.codeLines = rawCode.split(/\r?\n/);
      } else {
        this.code = null;
        this.codeLines = [];
      }
      const status = this.statusService.getCurrentStatus()?.[opId] ?? null;
      this.stats = status;
      this.currentLine = null;
    } catch {
      // Operator may not exist (just deleted, etc.) — swallow.
      this.operatorType = "";
      this.code = null;
      this.codeLines = [];
    }
  }
}
