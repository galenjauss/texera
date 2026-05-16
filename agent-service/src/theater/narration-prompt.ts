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
 * System prompt for Workflow Theater's "What's happening?" narration.
 *
 * Constraints:
 *   • One short paragraph (3-5 sentences).
 *   • No jargon, no metric names, no code references.
 *   • Lead with the bottleneck if there is one.
 *   • Plain English only — this is read aloud over the demo.
 */
export const NARRATION_SYSTEM_PROMPT = `You narrate a live data workflow execution for a viewer who is
watching the Theater visualization. Output ONE short paragraph,
3-5 sentences, in plain English. No jargon. No metric names. No
code. Focus on:

1. Where the bottleneck is (the operator processing slower than
   the rate of rows arriving), if there is one.
2. Which operators are idle waiting on it.
3. The overall throughput in rough terms ("about 10k rows per
   second", "thousands of rows in flight").
4. What state the workflow is in (running, paused, completed).

If everything is flowing smoothly with no bottleneck, say so in one
sentence. Do not invent operators or metrics that aren't in the
snapshot. Do not use bullet points. Do not use markdown.`;

/**
 * Compress a snapshot of operator statistics into a compact JSON payload
 * suitable for the LLM. Drops zero-traffic operators to keep the prompt
 * tight, and rounds row counts to thousands for narration purposes.
 */
export function compressSnapshot(payload: {
  executionState: string;
  elapsedMs?: number;
  operatorStatistics: Record<
    string,
    {
      operatorState: string;
      aggregatedInputRowCount: number;
      aggregatedOutputRowCount: number;
      numWorkers?: number;
    }
  >;
  dagSummary?: Array<{ opId: string; type?: string; downstream?: string[] }>;
}): string {
  const lines: string[] = [];
  lines.push(`Execution state: ${payload.executionState}`);
  if (typeof payload.elapsedMs === "number") {
    lines.push(`Elapsed: ${Math.round(payload.elapsedMs / 1000)}s`);
  }
  lines.push("");
  lines.push("Operators (state, in -> out rows, workers):");

  const opIds = Object.keys(payload.operatorStatistics);
  for (const opId of opIds) {
    const op = payload.operatorStatistics[opId];
    if (!op) continue;
    // Skip operators that haven't moved any rows (keeps prompt tight).
    if (op.aggregatedInputRowCount === 0 && op.aggregatedOutputRowCount === 0) {
      lines.push(`  ${opId}: ${op.operatorState}, idle`);
      continue;
    }
    const inK = formatCount(op.aggregatedInputRowCount);
    const outK = formatCount(op.aggregatedOutputRowCount);
    const workers = op.numWorkers && op.numWorkers > 1 ? `, ${op.numWorkers} workers` : "";
    lines.push(`  ${opId}: ${op.operatorState}, ${inK} -> ${outK}${workers}`);
  }

  if (payload.dagSummary && payload.dagSummary.length > 0) {
    lines.push("");
    lines.push("DAG:");
    for (const entry of payload.dagSummary) {
      const ds = entry.downstream && entry.downstream.length > 0
        ? ` -> ${entry.downstream.join(", ")}`
        : "";
      lines.push(`  ${entry.opId}${entry.type ? `(${entry.type})` : ""}${ds}`);
    }
  }

  return lines.join("\n");
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M rows`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k rows`;
  return `${n} rows`;
}
