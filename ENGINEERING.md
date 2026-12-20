# Engineering notes

## Coverage and checks

| Requirement | Implementation | Exercise or automated check |
|---|---|---|
| FR-1.1–1.3 | Create a room, issue an invite capability and exchange it for a named member session. | The phone flow uses a second browser context. The invite itself cannot read the stream. |
| FR-1.4–1.6 | Presence, explicit leave, incident-scoped authorization, serialized closure and separate review access. | Leave, missed heartbeats, rejoin, cross-room denial, open guest window at close. |
| FR-2.1–2.4 | Server-derived elapsed time, optional browser GPS, assigned team, movement trails, stationary map badges, drone bearings, camera cones, incident center, versioned geometry and ghosted superseded boundaries. | Deny location for unavailable status. Move the incident center. Redraw an area and confirm the replaced outline stays visible. |
| FR-3.1–3.3 | TrainingSimulator implements the sample interface in backend/simulator.py. Each sample records drones with position, frame seed, per-drone `frameAt`/`telemetryAt`/`positionAt`/`linkLost`, camera, state, warnings and an open dictionary of fields shown dynamically on cards and in details. | Peak temperature appears only on the thermal camera. Freeze one drone's video while the second drone stays live. |
| FR-4.1–4.4 | Photos, group and direct messages, quick field presets, urgent notices, acknowledgement events with disconnected recipient status, tracked `drone_request`/`drone_request_status` lifecycle and references to immutable map, position and camera events. | Check recipient filtering on both the event and the photo endpoint. Concurrent redraws of the same version conflict. Complete a drone request lifecycle in the UI and backend tests. |
| FR-5.1–5.3 | Live catch-up with an auto-expanded situation brief for joining guests, searchable review, key-moment replay jumps, Markdown summary export, SQLite protections and no edit endpoints. | Pagination beyond 500 records, review-only key, guest brief check, `.md` export check, post-close write attempts and trigger checks. |

## Time and connectivity

The server appends events in transaction order. IDs are the tie-breaker when timestamps match. Times are Unix milliseconds displayed in the viewer's local time. This orders reports as received. An offline observation may have occurred before an earlier server report. The seeded exercise backdates its fictional opening events.

The client polls roughly every 1.75 seconds after a completed request and backs off up to 8 seconds on repeated failures (3s, 5s, 8s), triggering an immediate sync on browser `online` events. It maintains a cursor and advances through filtered pages. The first live sync omits obsolete high-frequency samples while preserving referenced message and drone-request events. Photos load on demand. JSON compression, locally drawn frames and a small event stream keep visual traffic off the critical message path. Failed queueable actions (messages, acknowledgements, shapes, drone requests) are held in a tab-scoped session-storage outbox and sent sequentially on reconnect using their original idempotency nonce. Low-bandwidth mode (toggled manually or triggered by slow responses or constrained browser hints) pauses continuous canvas redraws and lowers photo upload size while keeping alerts, telemetry and on-demand snapshots available. There is no background delivery after a tab is closed.

| State | Rule |
|---|---|
| Unavailable | No value has been supplied, or location sharing has stopped. |
| Disconnected | An existing value has a failed viewer connection, no successful sync for over 12 seconds, or a disconnected source. |
| Live | Last report at most 6 seconds old while connected. |
| Delayed | More than 6 and at most 12 seconds old. |
| Stale | More than 12 seconds old with the viewer still connected. |

A member is marked disconnected after 16 seconds without a heartbeat. Presence and GPS are separate. A device can stay connected without a current position. Unchanged fixes and missing fixes cannot establish a person's safety. The training simulator emits samples approximately every three seconds while someone is connected. Each drone carries independent `frameAt`, `telemetryAt`, `positionAt` and `linkLost` fields. Global pause stops all samples; owner-triggered `fault` events isolate video freezes, telemetry freezes or link loss to a single drone. Delayed, stale or disconnected camera feeds dim or desaturate the canvas with a centered age label. A disconnected viewer cannot receive a closure until reconnection, but subsequent API reads are denied. Historical frames and deliberate freezes are labeled Recorded.

## Integrity and privacy

- Each capability has 32 random bytes. The database stores a digest. A URL fragment carries the initial capability, the client clears the fragment, and further requests use the Authorization header. The current tab uses session storage. Anyone holding a link can exercise its authority. Names and team labels are self-reported.
- The server derives the room from the capability. Recipient and reference checks run inside the same SQLite transaction as the write. The closed room is sealed. An owner or designated reviewer can see the entire record after closure. Append-only triggers guard application data, but a database administrator can replace the file.
- Strict field allowlists, bounded coordinates and message sizes, rejection of control characters, parameterized queries, escaped React text, restricted browser origins and security headers limit input and rendering risk. Pillow decodes supported image formats, bounds pixel count, and writes a new JPEG. Original metadata is not deliberately retained. POST limits are process-local. The service accepts fixed-length JSON requests up to 1.6 MB.
- A unique actor and nonce pair makes action retries idempotent, including actions flushed from the session-scoped outbox on reconnect. The outbox is cleared when the incident closes. GPS requires consent. There is no permanent account recovery. Losing the private owner link and tab loses management access.
- The simulator is replaceable at backend/store.py. Samples carry per-drone video, telemetry and position timestamps, though a real adapter would still supply a live frame source. The supplied renderer reconstructs a stylized training view from the recorded frame seed. It does not georegister video pixels to the geographic map.
- The mobile layout separates the map and activity panels. A persistent urgent alert remains available across panels. The UI uses short CSS press feedback and a 200 ms dialog transition. Reduced motion removes scaling and movement. Frequent data updates have no entrance animation.

## Research informing the implementation

- [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) informed the use of high-entropy opaque capabilities. [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) informed the size limits, format allowlist and image rewrite.
- [SQLite transaction semantics](https://www.sqlite.org/lang_transaction.html) guided the use of BEGIN IMMEDIATE for concurrent closure, redraw and append operations.
- [MDN geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition) explains the secure-context and permission constraints. [MDN network status](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine) informed the use of successful requests and data age to determine freshness.
- [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) guided attribution, origin referrers and on-demand geographic tiles. No tile prefetching is used.
- [WCAG target sizing](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) informed the touch controls. Automated checks are a baseline. Physical-device and assistive-technology testing remain necessary.
