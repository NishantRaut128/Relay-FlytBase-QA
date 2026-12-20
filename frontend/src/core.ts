import { BUGS } from "./bugs";
export type Point = [number, number];
export type DroneData = {
  id: string;
  point: Point;
  heading: number;
  state: string;
  camera: string;
  fields: Record<string, unknown>;
  warnings: string[];
  frame: number;
  frameAt?: number;
  telemetryAt?: number;
  positionAt?: number;
  linkLost?: boolean;
  videoUrl?: string;
  videoEnabled?: boolean;
};
export type DroneRequest = {
  id: number;
  at: number;
  actor: number;
  text: string;
  points?: Point[];
  ref?: number;
  subject?: number;
  status: string;
  assignedDrone?: string;
  updatedBy?: number;
  updatedAt: number;
  note?: string;
};
export type Entry = {
  id: number;
  at: number;
  actor: number;
  kind: string;
  name?: string;
  team?: string;
  role?: string;
  text?: string;
  points?: Point[];
  urgent?: boolean;
  photo?: boolean;
  to?: number[];
  ref?: number;
  drones?: DroneData[];
  accuracy?: number;
  target?: string;
  scope?: string;
  status?: string;
  subject?: number;
};
export type Person = Entry & {
  status: string;
  location?: Entry;
  since?: number;
  trail?: Point[];
};
export type SupersededShape = Entry & { replacedBy: number };
export type Session = { key: string; invite?: string; review?: string };
export type Snapshot = {
  room: {
    title: string;
    start: number;
    end: number | null;
    demo: number;
    center: Point;
    paused: number;
  };
  me: number;
  role: string;
  events: Entry[];
  now: number;
  more: boolean;
  cursor: number;
};
export const center: Point = [18.656, 73.83];
export const marks = ["pin", "line", "area"];
export const STATIONARY_MS = 600000;
export type QueuedAction = { nonce: string; body: Record<string, unknown>; queuedAt: number };
export const QUEUEABLE_KINDS = new Set([
  "message",
  "ack",
  "pin",
  "line",
  "area",
  "move",
  "remove",
  "drone_request",
  "drone_request_status",
]);
export function makeNonce(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
}
export function isNetworkError(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  return typeof status !== "number" || status >= 500;
}
function outboxKey(key: string) {
  return "relay_outbox_" + key.slice(0, 12);
}
export function loadOutbox(key: string): QueuedAction[] {
  try {
    const raw = sessionStorage.getItem(outboxKey(key));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
export function saveOutbox(key: string, items: QueuedAction[]): void {
  try {
    if (items.length) sessionStorage.setItem(outboxKey(key), JSON.stringify(items));
    else sessionStorage.removeItem(outboxKey(key));
  } catch {
    // Ignore storage quota or restricted sessionStorage errors.
  }
}
export function formatField(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
export function summarize(events: Entry[]) {
  const people = new Map<number, Person>(),
    shapes = new Map<number, Entry>(),
    superseded = new Map<number, SupersededShape>(),
    requests = new Map<number, DroneRequest>(),
    faults = new Map<string, Set<string>>();
  let sample: Entry | undefined, move: Entry | undefined;
  for (const e of events) {
    if (e.kind === "joined") people.set(e.actor, { ...e, status: "connected" });
    const p = people.get(e.actor);
    if (p) {
      if (["leave", "disconnected", "reconnected"].includes(e.kind))
        p.status = e.kind === "leave" ? "left" : e.kind === "reconnected" ? "connected" : e.kind;
      if (e.kind === "position") {
        const pt = e.points![0];
        const [lat, lng] = pt,
          old = p.location?.points![0];
        if (!old || Math.hypot(lat - old[0], lng - old[1]) > 0.00005) p.since = e.at;
        const lastTrail = p.trail?.[p.trail.length - 1];
        if (!lastTrail || Math.hypot(lat - lastTrail[0], lng - lastTrail[1]) > 0.00003) {
          p.trail = [...(p.trail || []), pt].slice(-4);
        }
        p.location = e;
      }
      if (e.kind === "stop") p.location = undefined;
    }
    if (e.kind === "move") move = e;
    if (e.kind === "sample") sample = e;
    if (marks.includes(e.kind) || e.kind === "remove") {
      if (e.ref) {
        const prev = shapes.get(e.ref);
        if (prev && e.kind !== "remove") {
          superseded.set(e.id, { ...prev, replacedBy: e.id });
        }
        shapes.delete(e.ref);
        if (e.kind === "remove") superseded.delete(e.ref);
      }
      if (e.kind !== "remove") shapes.set(e.id, e);
    }
    if (e.kind === "fault" && e.target && e.scope) {
      if (e.scope === "clear") faults.set(e.target, new Set());
      else {
        const set = faults.get(e.target) || new Set<string>();
        set.add(e.scope);
        faults.set(e.target, set);
      }
    }
    if (e.kind === "drone_request") {
      requests.set(e.id, {
        id: e.id,
        at: e.at,
        actor: e.actor,
        text: e.text || "Drone check requested",
        points: e.points,
        ref: e.ref,
        subject: e.subject,
        status: "requested",
        updatedAt: e.at,
      });
    }
    if (e.kind === "drone_request_status" && e.ref && e.status) {
      const req = requests.get(e.ref);
      if (req) {
        req.status = e.status;
        if (e.target) req.assignedDrone = e.target;
        req.updatedBy = e.actor;
        req.updatedAt = e.at;
        if (e.text) req.note = e.text;
      }
    }
  }
  return { people, shapes, superseded, sample, move, requests, faults };
}
export type Summary = ReturnType<typeof summarize>;
export function exportIncidentMarkdown(
  room: Snapshot["room"],
  events: Entry[],
  model: Summary,
  verbs: Record<string, string>,
): string {
  const nameOf = (id: number) => model.people.get(id)?.name || "Simulator";
  const endMs = room.end ?? Date.now();
  const centerPt = model.move?.points?.[0] || room.center;
  const lines: string[] = [
    `# Incident Report: ${room.title}`,
    "",
    `- **Started:** ${new Date(room.start).toISOString()} (${new Date(room.start).toLocaleString()})`,
    `- **Ended:** ${room.end ? `${new Date(room.end).toISOString()} (${new Date(room.end).toLocaleString()})` : "Active"}`,
    `- **Duration:** ${duration(endMs - room.start)}`,
    `- **Incident Center:** ${coords(centerPt)}`,
    "",
    "## Participants",
    "",
  ];
  for (const p of model.people.values()) {
    lines.push(`- **${p.name}** (${p.team || "Team unknown"}, ${p.role || "member"}) — ${p.status}`);
  }
  lines.push("", "## Active Map Markers & Boundaries", "");
  if (model.shapes.size) {
    for (const s of model.shapes.values()) {
      const pt = s.points?.[0] ? coords(s.points[0]) : "—";
      lines.push(`- **${s.kind.toUpperCase()}**: ${s.text || "Untitled"} (${pt})`);
    }
  } else {
    lines.push("- None");
  }
  if (model.superseded.size) {
    lines.push("", `_Superseded boundaries recorded: ${model.superseded.size}_`);
  }
  const acks = events.filter((e) => e.kind === "ack");
  const urgents = events.filter((e) => e.kind === "message" && e.urgent);
  lines.push("", "## Urgent Orders & Acknowledgements", "");
  if (urgents.length) {
    for (const u of urgents) {
      const receipts = acks.filter((a) => a.ref === u.id);
      const ackSummary = receipts.length
        ? receipts.map((a) => `${nameOf(a.actor)} at ${clock(a.at)}`).join(", ")
        : "None recorded";
      lines.push(`- **${clock(u.at)} · ${nameOf(u.actor)}**: ${u.text || "(photo)"}`);
      lines.push(`  - Acknowledged: ${ackSummary}`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("", "## Drone Requests", "");
  if (model.requests.size) {
    for (const r of model.requests.values()) {
      const droneLabel = r.assignedDrone ? ` (${r.assignedDrone})` : "";
      lines.push(
        `- **#${r.id} [${r.status}${droneLabel}]** — ${nameOf(r.actor)}: ${r.text}`,
      );
    }
  } else {
    lines.push("- None");
  }
  lines.push("", "## Chronological Key Timeline", "");
  for (const e of events) {
    if (e.kind === "sample" || e.kind === "position") continue;
    const textPart = e.text ? ` — ${e.text.replace(/\s+/g, " ")}` : "";
    lines.push(`- \`${clock(e.at)}\` · #${e.id} · **${nameOf(e.actor)}** ${verbs[e.kind] || e.kind}${textPart}`);
  }
  return lines.join("\n") + "\n";
}
const freshnessRank: Record<string, number> = {
  Live: 0,
  Delayed: 1,
  Stale: 2,
  Disconnected: 3,
  Unavailable: 4,
};
export function droneFreshness(
  d: DroneData,
  sampleAt: number,
  now: number,
  offline: boolean,
  closed: boolean,
) {
  if (closed)
    return {
      video: "Recorded",
      telemetry: "Recorded",
      overall: "Recorded",
      videoAge: 0,
      telemetryAge: 0,
    };
  const lost = offline || Boolean(d.linkLost);
  const videoAt = d.frameAt ?? sampleAt;
  const telemetryAt = d.telemetryAt ?? sampleAt;
  const video = freshness(now - videoAt, lost);
  const telemetry = BUGS.staleTelemetry
    ? "Live"
    : freshness(now - telemetryAt, lost);
  const overall = (freshnessRank[video] ?? 0) >= (freshnessRank[telemetry] ?? 0) ? video : telemetry;
  return {
    video,
    telemetry,
    overall,
    videoAge: Math.max(0, Math.floor((now - videoAt) / 1000)),
    telemetryAge: Math.max(0, Math.floor((now - telemetryAt) / 1000)),
  };
}
export function freshness(age: number | undefined, lost = false) {
  return age === undefined
    ? "Unavailable"
    : lost
      ? "Disconnected"
      : age > 12000
        ? "Stale"
        : age > 6000
          ? "Delayed"
          : "Live";
}
export const initials = (s = "") =>
  s
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
export const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB");
export const duration = (ms: number) =>
  [3600, 60, 1]
    .map((unit, i) =>
      String(Math.floor(Math.max(0, ms) / 1000 / unit) % (i ? 60 : 10000)).padStart(2, "0"),
    )
    .join(":");
export const coords = (point: Point) => point.map((x) => x.toFixed(5)).join(", ");
export async function api(path: string, key = "", body?: unknown) {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(data.detail || "Request failed (" + response.status + ")"), {
      status: response.status,
    });
  return data;
}
export async function compress(file: File, lowBandwidth = false) {
  const bitmap = await createImageBitmap(file);
  const maxDim = lowBandwidth ? 720 : 1200;
  const quality = lowBandwidth ? 0.55 : 0.78;
  const ratio = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * ratio;
  canvas.height = bitmap.height * ratio;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality).split(",")[1];
}
