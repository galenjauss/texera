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

import { Elysia, t } from "elysia";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { getBackendConfig } from "../api/backend-api";
import { env } from "../config/env";
import { createLogger } from "../logger";
import { NARRATION_SYSTEM_PROMPT, compressSnapshot } from "./narration-prompt";

const log = createLogger("Theater");

const NarrateBodySchema = t.Object({
  executionState: t.String(),
  elapsedMs: t.Optional(t.Number()),
  operatorStatistics: t.Record(
    t.String(),
    t.Object({
      operatorState: t.String(),
      aggregatedInputRowCount: t.Number(),
      aggregatedOutputRowCount: t.Number(),
      numWorkers: t.Optional(t.Number()),
    })
  ),
  dagSummary: t.Optional(
    t.Array(
      t.Object({
        opId: t.String(),
        type: t.Optional(t.String()),
        downstream: t.Optional(t.Array(t.String())),
      })
    )
  ),
  modelType: t.Optional(t.String()),
});

/**
 * Default model — matches the agent service's general default. LiteLLM aliases
 * map this to the underlying provider via litellm-config.yaml.
 */
const DEFAULT_MODEL = "claude-haiku-4-5";

/**
 * Theater narration router. Mount under env.API_PREFIX so the final route is
 * `${API_PREFIX}/theater/narrate`.
 */
export const theaterRouter = new Elysia({ prefix: "/theater" })
  .onError(({ error, set }) => {
    log.error({ err: error }, "theater narrate error");
    set.status = 500;
    return { error: error instanceof Error ? error.message : String(error) };
  })
  .post(
    "/narrate",
    async ({ body, set }) => {
      const startMs = Date.now();
      const backend = getBackendConfig();
      const openai = createOpenAI({
        baseURL: `${backend.modelsEndpoint}/api`,
        apiKey: env.LLM_API_KEY,
      });

      const model = body.modelType ?? DEFAULT_MODEL;
      const userPrompt = compressSnapshot(body);

      try {
        const result = await generateText({
          model: openai.chat(model),
          system: NARRATION_SYSTEM_PROMPT,
          prompt: userPrompt,
          temperature: 0.5,
          // Keep responses tight. Most narrations fit in ~120 tokens.
          maxOutputTokens: 220,
        });
        const elapsedMs = Date.now() - startMs;
        log.info({ elapsedMs, model, chars: result.text.length }, "narration generated");
        return {
          narration: result.text.trim(),
          elapsedMs,
          model,
        };
      } catch (err) {
        log.error({ err }, "narration LLM call failed");
        set.status = 502;
        return {
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    {
      body: NarrateBodySchema,
    }
  );
