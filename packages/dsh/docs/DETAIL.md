# Silicon Buddy Wrapped (DSH Bundle)

Native DeepSeek Harness bundle plugin for **Silicon Buddy Wrapped** (compatible with official `dsh web`, DSH Desktop, and community DSH Studio shells):

- **Auto-registered Skill**: Bundles `silicon-buddy-wrapped` into DSH's global skill registry with exact local runtime paths.
- **Native Sidebar Panel**: Adds a **Silicon Buddy** panel to the left navigation rail for Agent Wrapped and the built-in Agent Checkup (Beta) quick pulse.
- **Privacy & Security by Design**:
  - Never scans automatically on install or page load; shows dry-run harness detection until you explicitly click **Scan Local Harnesses**.
  - Runs local read-only scanning in an isolated child process with a single-flight lock and timeout; zero outbound network calls and zero Host LLM calls.
  - Renders report HTML strictly inside a sandboxed `srcdoc` iframe (`sandbox="allow-scripts allow-downloads"`, no `allow-same-origin`, strict CSP) so report content can never access DSH session credentials.
- **Agent-Native Narrative Handoff**: Clicking **Draft with DSH Agent** opens a DSH session with a prefilled prompt so your own agent crafts `narrative.json` from the redacted `summary.json`.
