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
 * Theater color palette — locked in PROJECT.md.
 * Used by particle pool, operator glow, and queue renderer (T04+).
 */

export const THEATER_COLORS = {
  background: "oklch(12% 0.01 250)",
  edgeDefault: "oklch(50% 0.02 250)",

  particleBlue: "oklch(72% 0.18 240)",
  particleCyan: "oklch(80% 0.16 200)",
  particleMagenta: "oklch(70% 0.22 330)",
  particleAmber: "oklch(82% 0.18 80)",

  glowActive: "oklch(80% 0.16 200)",
  queueWarning: "oklch(75% 0.18 60)",
  queueCritical: "oklch(65% 0.22 25)",
} as const;

export type OperatorRole = "source" | "transform" | "join" | "sink";

export function particleColorFor(role: OperatorRole): string {
  switch (role) {
    case "source":
      return THEATER_COLORS.particleBlue;
    case "transform":
      return THEATER_COLORS.particleCyan;
    case "join":
      return THEATER_COLORS.particleMagenta;
    case "sink":
      return THEATER_COLORS.particleAmber;
  }
}
