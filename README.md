# Relay

A browser workspace for live incident response exercises. FastAPI serves a React and TypeScript client on the same origin. One SQLite file holds the incident record. The two demonstration cameras are procedural simulations.

## Run locally

Use Python 3.13, Node 22.12+ and npm. From the extracted project directory on macOS or Linux, run the following commands.

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8041
```

On Windows use `py -3.13` for the first command and `.venv\Scripts\python.exe` for the environment's Python. Visit [Relay](http://127.0.0.1:8041). No account, API key or external database is needed. The first visit opens a private training exercise with fictional responders. A separate tab with a fresh session starts a separate exercise.

For frontend development, run the API on port 8000 and use `npm run dev --prefix frontend` in another terminal. Rebuild before testing the single-server version.

## Try a response

1. **Explore the exercise.** Select Atlas 01 or 02. Compare the optical and thermal telemetry. Freeze a frame and reference it in an update. The original frame is available from event details.
2. **Start your own incident.** Choose **New incident** on desktop or open the incident name on mobile. Enter a title, name, team and coordinates. Save the private owner link from settings. Only the current session stays in the tab. New incidents have a geographic map, two simulated drones and no fictional team members.
3. **Invite a second person.** Copy the participant link into a private window on the same computer. For another device, serve the app on a reachable HTTPS origin and copy the link from that origin. A localhost link points to the device opening it. Joining guests open with the Situation brief expanded in Updates so they can catch up without a manual briefing. Use the People view to opt into location sharing.
4. **Coordinate.** Select Pin, Line or Area, tap the map and confirm with the check mark. Keyboard users can pan with arrow keys and add the map center with the plus control. Open a shape to redraw, remove or reference it. Redrawing a line or area leaves a faint outline of the replaced boundary. Any participant can send a tracked drone request from a map shape or via **Request overwatch** in People, then update its status (**Accepted**, **On target**, **Complete**) in Updates.
5. **Communicate.** Choose Everyone or select recipients, add a photo or text, or pick one of the quick field presets in the composer. Mark time-sensitive updates Urgent and acknowledge from the second window. Event details record acknowledgement times and show whether unacknowledged recipients are currently disconnected. An acknowledgement records an explicit action. Silence does not establish receipt.
6. **Simulate trouble.** Pause the simulator globally in settings, or open **Per-drone fault simulation** to freeze one drone's video or disconnect its link while the other stays live. Toggle **Low-bandwidth mode** in settings to pause continuous video redraws while keeping alerts, telemetry and on-demand snapshots available. Take one browser offline in DevTools, then reconnect. Queued messages, acknowledgements, shapes and drone requests stay visible in Updates with a cancel option and send automatically when connectivity returns.
7. **Review.** End the incident as owner. Guest sessions lose access. Use the history search, enable GPS and drone samples, scrub the replay slider or jump with the **Key moments** buttons. Choose **Export summary (.md)** for a local Markdown report. Open settings to copy a separate read-only review link. Review includes private communications and photos. Treat that link as confidential.

## Test

```sh
.venv/bin/python -m pytest -q
.venv/bin/ruff check backend
cd frontend
npx playwright install chromium
npm test
```

The browser tests require the built server on port 8041, or set RELAY_URL. They create exercises. Use a disposable database by setting RELAY_DB to a test file before starting the server. The backend tests use temporary databases. RELAY_CHROME can point to an installed Chromium executable.

## Boundaries

This is an exercise application. The simulation is synthetic, including fire imagery for all incidents. There is no real aircraft connection or flight control. Real geographic maps request tiles from OpenStreetMap, which can reveal the viewed region to the tile provider. The training map, fonts and simulated imagery are local.

The default database is relay.sqlite in the server working directory. Keep it and any backups private. Run one worker. Use HTTPS for non-local testing. Before operational deployment, address verified identity, revocation and token rotation, retention policy, encrypted storage, capacity and failover, and independently validated telemetry and delivery guarantees.

See [Engineering notes](ENGINEERING.md) for the requirement mapping, edge cases, research and trade-offs.
