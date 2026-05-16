# Workflow Theater

> *The user-experience layer for Texera's IcedTea (VLDB 2025) and UDON
> (SIGMOD 2024). Where those systems answer "can the engine do this?",
> Theater answers "can a human watching a 30-second execution actually
> see what's happening?"*

A submission for the **2026 Texera Agent Hackathon**, targeting the
**Best Data Experience** track.

## What it is

Workflow Theater turns a Texera execution from an opaque progress bar
into a legible piece of data physics:

- **Particles flow along DAG edges** in proportion to real throughput,
  driven by `OperatorStatisticsUpdateEvent` — the same WebSocket events
  the existing UI already consumes.
- **Operators glow** when actively processing. Color and pulse rate
  encode their `operatorState`.
- **Bottlenecks accumulate visible queues** at backed-up edges, ramping
  blue → orange → red as queue depth grows.
- **Clicking a particle** surfaces a real sample tuple from
  `OperatorCurrentTuplesUpdateEvent`.
- **Clicking a Python UDF** opens a side panel that highlights the
  *current Pdb line* being executed on a sample tuple — the **UDON**
  signal, surfaced for the audience.
- A **time-travel scrubber** at the bottom rewinds the visual state
  through cached snapshots — the **IcedTea** primitive made watchable.
- A **"What's happening?"** button asks the agent to narrate the live
  execution in one plain-English paragraph.

## Why this wins Best Data Experience

The track explicitly calls for *"monitoring/alerting on workflow issues"*
and *"better data representation and visualization."* Theater is the HCI
surface on top of two existing Texera research papers from the judges'
own ecosystem:

| Paper | First author | Venue | Theater nod |
|---|---|---|---|
| **IcedTea** — *Efficient and Responsive Time-Travel Debugging in Dataflow Systems* | Zuozhi Wang | VLDB 2025 | Scrubber rewinds snapshots; "Deep replay" button hooks into `executeWorkflowWithReplay`. |
| **UDON** — *Efficient Debugging of UDFs with Line-by-Line Control* | Yicong Huang | SIGMOD 2024 | UDF side panel parses Pdb signal from `ConsoleUpdateEvent` and highlights the current line. |

Theater elevates these systems — it doesn't compete with them.

## How it's built

| Decision | Reason |
|---|---|
| Canvas overlay above JointJS, CSS-transform synced to `paper.translate()` / `paper.scale()` every frame | Lets particles pan/zoom with the DAG while leaving JointJS interactions completely untouched. |
| Pre-allocated `ParticlePool` of 1000 particles + free-index list | Zero rAF allocations. Spawn returns `null` when saturated; caller drops the spawn rather than blocking. |
| Per-edge `EdgeGeometryCache` LUT of 64 (x, y) samples via JointJS `g.Path.pointAt()` | Orders of magnitude cheaper than calling `pointAt` per particle per frame. 500ms TTL picks up reroutes. |
| Hard-coded spawn rate replaced in T05 by `outputPortMetrics` delta × 0.01, capped at 30/sec, exponentially smoothed at 3/sec | Particle density tracks real throughput. ~95% convergence in 1s, avoiding flicker. |
| Bottleneck = `arrivals_per_sec - target_aggregated_output_per_sec`, clamped 0..5000, decays at 600/sec | Captures backpressure on a slow operator. Trades a known false-positive on filter operators for demo clarity. |
| Snapshot buffer of 600 ticks (10 min at 1Hz) for the scrubber | Cheap, deterministic rewind. No engine round-trip. |
| Native rAF + Canvas 2D | 60fps at 750 visible particles. No new dependency needed. d3-shape and JointJS are already installed. |

Full architectural decisions and per-task briefs live in
[hackathon-notes/theater/](../hackathon-notes/theater/) for those who
forked this repo to extend it.

## What it does NOT touch

- The Amber Scala engine
- The workflow execution protocol
- The single-node Docker compose layout
- Any existing Texera operator runtime

The only backend change is one new Elysia route in agent-service,
proxied through nginx, that powers the optional narration accent.
Frontend changes are strictly additive — every Theater component is
mounted conditionally inside the existing workflow editor.

## Try it

```bash
# 1. Bring up Texera as you normally would
cd bin/single-node
export ANTHROPIC_API_KEY=...    # only needed for narration
docker compose --profile examples up

# 2. Open the workspace
open http://localhost:8080      # login: texera / texera

# 3. Open any workflow, click the "Theater" toggle (bottom-left)
# 4. Hit Run, watch the data move
```

For the hackathon demo workflow, see
[hackathon-notes/theater/DEMO-PREP.md](../hackathon-notes/theater/DEMO-PREP.md).

## Demo video

(YouTube link inserted at submission time — see DEMO-SCRIPT.md for the
beat-by-beat shot list.)

## Hackathon details

- **Track:** Best Data Experience (Zuozhi Wang, Snowflake)
- **Stretch:** Best Texera Innovation (all three judges)
- **PR:** `feat-workflow-theater` → `main` on `github.com/galenjauss/texera`
- **Author:** Galen Jauss (gjauss@uci.edu)
- **Approach:** Solo developer, AI-assisted implementation via
  Claude Code
