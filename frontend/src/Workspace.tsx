import { BUGS } from "./bugs";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  ChevronDown,
  Users,
  UserPlus,
  Clock3,
  Send,
  Camera,
  Maximize2,
  Radio,
  MapPin,
  History,
  MessagesSquare,
  Settings2,
  CheckCheck,
  TriangleAlert,
  X,
  Plus,
  LocateFixed,
  Map as MapIcon,
  Drone,
  Reply,
  ChevronRight,
  Ellipsis,
  Download,
} from "lucide-react";
import {
  QUEUEABLE_KINDS,
  STATIONARY_MS,
  api,
  clock,
  compress,
  coords,
  droneFreshness,
  duration,
  exportIncidentMarkdown,
  formatField,
  freshness,
  initials,
  isNetworkError,
  loadOutbox,
  makeNonce,
  marks,
  saveOutbox,
  summarize,
  type Entry,
  type Point,
  type QueuedAction,
  type Session,
  type Snapshot,
} from "./core";
import { Brand, StartForm } from "./Onboarding";
import { MapView } from "./MapView";
import { Scene } from "./Scene";
import { LiveVideo } from "./LiveVideo";

import { Dialog, LinkBox, Photo } from "./Controls";
const verbs: Record<string, string> = {
  joined: "joined",
  leave: "left",
  message: "sent a message",
  position: "shared location",
  stop: "stopped sharing location",
  pin: "dropped a pin",
  line: "marked a line",
  area: "marked an area",
  move: "moved the incident",
  remove: "removed a marker",
  ack: "acknowledged",
  pause: "paused simulation",
  resume: "resumed simulation",
  fault: "updated drone fault",
  drone_request: "requested drone view",
  drone_request_status: "updated drone request",
  sample: "reported telemetry",
  close: "closed the incident",
};
const quickPresets = [
  { label: "Hazard spotted", text: "Hazard spotted at my location." },
  { label: "Need drone overhead", text: "Need drone overhead." },
  { label: "Pulling back", text: "Pulling back now." },
];
function feedOverlayText(feedState: string, ageSec?: number): string | null {
  if (feedState === "Disconnected")
    return ageSec != null
      ? `Disconnected · Last frame ${ageSec}s ago`
      : "Disconnected · Last known view";
  if (feedState === "Stale")
    return ageSec != null ? `Stale · Last frame ${ageSec}s ago` : "Stale · Not updating";
  if (feedState === "Delayed")
    return ageSec != null ? `Delayed · ${ageSec}s behind` : "Delayed";
  if (feedState === "Unavailable") return "Feed unavailable";
  return null;
}
function summarizeTelemetry(fields?: Record<string, unknown>): string {
  const entries = Object.entries(fields || {});
  if (!entries.length) return "Telemetry unavailable";
  const present = entries.filter(([, v]) => v !== null && v !== undefined && v !== "");
  const chosen = (present.length ? present : entries).slice(0, 2);
  return chosen.map(([k, v]) => `${k}: ${formatField(v)}`).join(" · ");
}
type Props = {
  session: Session;
  data: Snapshot;
  enter: (s: Session) => void;
  lost: boolean;
  now: number;
  slowNetwork: boolean;
  syncNow: () => void;
};
export function Workspace({ session, data, enter, lost, now, slowNetwork, syncNow }: Props) {
  const { room, role, me, events } = data;
  const owner = role === "owner",
    closed = !!room.end;
  const [tab, setTab] = useState(closed ? "History" : "Updates"),
    [mobile, setMobile] = useState("Map");
  const [modal, open] = useState(""),
    [error, report] = useState(""),
    [query, search] = useState(""),
    [all, setAll] = useState(false);
  const [at, seek] = useState<number>(),
    [selected, select] = useState<number>(),
    [focus, locate] = useState<Point>();
  const [draw, tool] = useState(""),
    [points, setPoints] = useState<Point[]>([]),
    [replace, edit] = useState<number>();
  const [draft, write] = useState(""),
    [urgent, alert] = useState(false),
    [to, address] = useState<number[]>([]),
    [reply, link] = useState<number>(),
    [photo, attach] = useState<string>(),
    [busy, sending] = useState(false);
  const [frozen, freeze] = useState<Entry>();
  const [index, watch] = useState(0),
    [tracking, track] = useState(false);
  const [outbox, setOutbox] = useState<QueuedAction[]>(() => loadOutbox(session.key));
  const [manualLowBw, setManualLowBw] = useState(
    () => sessionStorage.getItem("relay_lowbw") === "1",
  );
  const [loadedSnapshots, setLoadedSnapshots] = useState<Record<string, number>>({});
  const [reqTarget, setReqTarget] = useState<{
    ref?: number;
    subject?: number;
    points?: Point[];
    label: string;
  }>();
  const [reqNote, setReqNote] = useState("");
  const [briefOpen, setBriefOpen] = useState(() => role === "member");
  const lowBandwidth = BUGS.ignoreLowBandwidth
    ? false
    : !closed && (manualLowBw || slowNetwork);
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;
  const flushing = useRef(false);
  const feed = useRef<HTMLDivElement>(null);
  const updateInput = useRef<HTMLInputElement>(null);
  const visible = useMemo(
    () => (at === undefined ? events : events.slice(0, at + 1)),
    [events, at],
  );
  const model = useMemo(() => summarize(visible), [visible]);
  const { sample, people, shapes, superseded, move, requests, faults } = model;
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const current = at !== undefined ? events[at].at : room.end || now;
  const offline = !closed && (lost || now - data.now > 12000);
  const state = closed ? "Recorded" : freshness(now - data.now, offline);
  const source = closed ? "Recorded" : freshness(sample ? now - sample.at : undefined, offline);
  const frame = frozen || sample;
  const drone = frame?.drones?.[index];
  const active = [...people.values()].filter((p) => p.status !== "left");
  const stationaryPeople = active.filter(
    (p) => p.since && p.location && current - p.since > STATIONARY_MS,
  );
  const center = move?.points?.[0] || room.center;
  const openRequests = [...requests.values()].filter((r) =>
    ["requested", "accepted", "on_target"].includes(r.status),
  );
  function openDroneRequest(target: {
    ref?: number;
    subject?: number;
    points?: Point[];
    label: string;
  }) {
    setReqTarget(target);
    setReqNote(
      target.subject != null
        ? `Keep overwatch on ${target.label}`
        : `Check ${target.label}`,
    );
    open("Request drone");
  }
  const entry = selected ? byId.get(selected) : undefined;
  const name = (id: number) => people.get(id)?.name || "Simulator";
  const audience = (ids?: number[]) =>
    ids?.length
      ? ids
          .map((id) => name(id) + (people.get(id)?.role === "simulation" ? " (sim)" : ""))
          .join(", ")
      : "Everyone";
  const updates = visible.filter((e) =>
    [
      "message",
      "pin",
      "line",
      "area",
      "remove",
      "move",
      "pause",
      "resume",
      "fault",
      "drone_request",
      "drone_request_status",
    ].includes(e.kind),
  );
  const acks = visible.filter((e) => e.kind === "ack");
  const pending = updates
    .filter(
      (e) =>
        e.urgent &&
        e.actor !== me &&
        !acks.some((a) => a.actor === me && a.ref === e.id) &&
        !outbox.some((q) => q.body.kind === "ack" && q.body.ref === e.id),
    )
    .at(-1);
  const urgentMessages = updates.filter((e) => e.kind === "message" && e.urgent);
  const activeWarnings = (sample?.drones || []).flatMap((d) =>
    d.warnings.map((w) => `${d.id}: ${w}`),
  );
  const disconnectedCount = active.filter((p) => p.status === "disconnected").length;
  const recentMilestones = updates.slice(-4).reverse();
  const milestones = useMemo(() => {
    const items: { idx: number; label: string }[] = [];
    let warned = false;
    events.forEach((e, idx) => {
      let tag = "";
      if (e.kind === "message" && e.urgent) tag = "Urgent";
      else if (e.kind === "area") tag = "Area";
      else if (e.kind === "line") tag = "Line";
      else if (e.kind === "move") tag = "Moved";
      else if (e.kind === "disconnected") tag = "Disconnect";
      else if (e.kind === "fault") tag = "Fault";
      else if (e.kind === "drone_request") tag = "Drone req";
      else if (e.kind === "close") tag = "Closed";
      else if (
        e.kind === "sample" &&
        !warned &&
        e.drones?.some((d) => d.warnings.length > 0)
      ) {
        warned = true;
        tag = "Warning";
      }
      if (tag) items.push({ idx, label: `${clock(e.at).slice(0, 5)} · ${tag}` });
    });
    return items;
  }, [events]);
  function downloadReport() {
    const md = exportIncidentMarkdown(room, events, model, verbs);
    const slug = room.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "incident";
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relay-${slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  const retry = useRef(new Map<string, string>());
  async function send(body: Record<string, unknown>) {
    const json = JSON.stringify(body);
    if (retry.current.size > 64) retry.current.clear();
    if (!retry.current.has(json)) retry.current.set(json, makeNonce());
    const nonce = retry.current.get(json)!;
    try {
      await api("action", session.key, { ...body, nonce });
      retry.current.delete(json);
      report("");
      return true;
    } catch (e) {
      if (isNetworkError(e) && !closed && QUEUEABLE_KINDS.has(String(body.kind))) {
        setOutbox((prev) =>
          prev.some((q) => q.nonce === nonce)
            ? prev
            : [...prev, { nonce, body, queuedAt: Date.now() }],
        );
        retry.current.delete(json);
        report("");
        return true;
      }
      report((e as Error).message + " · Refresh or retry.");
      return false;
    }
  }
  async function flushOutbox() {
    if (flushing.current || closed || !outboxRef.current.length) return;
    flushing.current = true;
    let flushedCount = 0;
    try {
      for (const item of [...outboxRef.current]) {
        try {
          
          await api("action", session.key, {
            ...item.body,
            nonce: item.nonce
          });

          if (BUGS.duplicateOfflineUpdates) {
            await api("action", session.key, {
              ...item.body,
              nonce: crypto.randomUUID()
            });
          }

          setOutbox((prev) => prev.filter((q) => q.nonce !== item.nonce));
          flushedCount += 1;
        } catch (err) {
          const status = (err as { status?: number } | null)?.status;
          if (status === 409) {
            setOutbox((prev) => prev.filter((q) => q.nonce !== item.nonce));
            flushedCount += 1;
          } else if (status === 403 || status === 410 || status === 422) {
            setOutbox((prev) => prev.filter((q) => q.nonce !== item.nonce));
            report("Queued action rejected: " + (err as Error).message);
          } else {
            break;
          }
        }
      }
    } finally {
      flushing.current = false;
      if (flushedCount > 0) syncNow();
    }
  }
  function toggleLowBandwidth() {
    setManualLowBw((prev) => {
      const next = !prev;
      sessionStorage.setItem("relay_lowbw", next ? "1" : "0");
      return next;
    });
  }
  useEffect(() => {
    saveOutbox(session.key, closed ? [] : outbox);
  }, [session.key, outbox, closed]);
  useEffect(() => {
    if (!offline && !lost && !closed && outbox.length > 0) {
      void flushOutbox();
    }
  }, [offline, lost, closed, outbox.length]);
  useEffect(() => {
    if (!tracking || closed) return;
    if (!navigator.geolocation) {
      report("Location requires HTTPS or localhost.");
      track(false);
      return;
    }
    const id = navigator.geolocation.watchPosition(
      ({ coords: c, timestamp }) => {
        if (Date.now() - timestamp < 6000)
          void send({
            kind: "position",
            points: [[c.latitude, c.longitude]],
            accuracy: c.accuracy,
          });
      },
      () => {
        report("Location unavailable. Check browser permissions.");
        track(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [tracking, closed]);
  useEffect(() => {
    if (closed) {
      open("");
      tool("");
      setTab("History");
      track(false);
      setOutbox([]);
    }
  }, [closed]);
  useEffect(() => {
    if (feed.current && tab === "Updates") feed.current.scrollTop = feed.current.scrollHeight;
  }, [updates.length, outbox.length, tab, mobile]);
  useEffect(() => {
    if (pending && !closed && now - pending.at < 8000) navigator.vibrate?.([200, 100, 200]);
  }, [pending?.id]);
  function jump(point: Point) {
    locate([...point]);
    setMobile("Map");
    open("");
  }
  function choose(id: number) {
    select(id);
    open("Event details");
  }
  function camera(i: number) {
    freeze(undefined);
    watch(i);
    open("Drone details");
  }
  function setDraw(kind: string, ref?: number) {
    edit(ref);
    tool(kind);
    setPoints([]);
    open("");
    setMobile("Map");
  }
  function compose(ref?: number, ids: number[] = []) {
    link(ref);
    address(ids);
    setTab("Updates");
    setMobile("Updates");
    open("");
  }
  function panel(s: string) {
    if (s !== "Map") setTab(s);
    setMobile(s);
  }
  function details(e: Entry) {
    const receipts = acks.filter((a) => a.ref === e.id);
    const awaiting = [...people.values()].filter(
      (p) =>
        p.actor !== e.actor &&
        p.at <= e.at &&
        (!e.to?.length || e.to.includes(p.actor)) &&
        !receipts.some((a) => a.actor === p.actor) &&
        !visible.some((a) => a.actor === p.actor && a.kind === "leave" && a.at <= e.at),
    );
    return (
      <>
        <small>
          {new Date(e.at).toLocaleString(navigator.language)} · #{e.id}
        </small>
        <h3>
          {name(e.actor)} {verbs[e.kind] || e.kind}
        </h3>
        {e.to?.length ? <p>To {audience(e.to)}</p> : null}
        {e.ref && <button onClick={() => choose(e.ref!)}>View original #{e.ref}</button>}
        <p>{e.text}</p>
        {e.photo && <Photo entry={e} token={session.key} />}
        {e.accuracy != null && <p>GPS accuracy ±{Math.round(e.accuracy)} m</p>}
        {e.points?.map((p, i) => (
          <button key={i} onClick={() => jump(p)}>
            <MapPin />
            {coords(p)}
          </button>
        ))}
        {e.drones?.map((d) => (
          <details key={d.id}>
            <summary>{d.id} · Recorded frame</summary>
            <div className="preview">
              <Scene drone={d} />
            </div>
            <pre>{JSON.stringify(d, null, 2)}</pre>
          </details>
        ))}
        {e.kind === "message" && (
          <p>
            Awaiting acknowledgement from{" "}
            {awaiting
              .map((p) =>
                offline
                  ? `${p.name} (status unknown)`
                  : p.status === "connected"
                    ? p.name
                    : `${p.name} (${p.status})`,
              )
              .join(", ") || "nobody"}
          </p>
        )}
        {receipts.map((a) => (
          <p key={a.id}>
            {name(a.actor)} acknowledged at {clock(a.at)}
          </p>
        ))}
        {!closed && (
          <div className="actions">
            {!e.to?.length && (
              <button onClick={() => compose(e.id)}>
                <Reply />
                Reference in update
              </button>
            )}
            {e.points && !e.to?.length && (
              <button
                onClick={() =>
                  openDroneRequest({
                    ref: e.id,
                    label: e.text || `Event #${e.id}`,
                  })
                }
              >
                <Drone />
                Ask drone team
              </button>
            )}
            {shapes.has(e.id) && (owner || e.actor === me) && (
              <>
                <button onClick={() => setDraw(e.kind, e.id)}>Redraw</button>
                <button
                  className="danger"
                  onClick={async () => {
                    if (await send({ kind: "remove", ref: e.id })) open("");
                  }}
                >
                  Remove
                </button>
              </>
            )}
          </div>
        )}
      </>
    );
  }
  const [limit, setLimit] = useState(100);
  const history =
    tab !== "History"
      ? []
      : events
          .filter(
            (e) =>
              (all || !["position", "sample"].includes(e.kind)) &&
              [name(e.actor), e.kind, e.text, clock(e.at), e.id, e.team, JSON.stringify(e.drones)]
                .join(" ")
                .toLowerCase()
                .includes(query.toLowerCase()),
          )
          .reverse();
  return (
    <main className={"workspace " + (mobile === "Map" ? "showMap" : "showPanel")}>
      <header>
        <h1 className="sr">{room.title}</h1>
        <Brand />
        <button className="title ghost" title={room.title} onClick={() => open("Incident")}>
          <span dir="auto">{room.title}</span>
          <ChevronDown />
        </button>
        <div className={"status " + state} role="status">
          {state}
        </div>
        <time>
          <Clock3 />
          {duration(current - room.start)}
        </time>
        <div className="spacer" />
        <button className="new ghost" onClick={() => open("New incident")}>
          <Plus />
          New incident
        </button>
        <button
          aria-label={active.length + " people"}
          className="ghost count"
          onClick={() => panel("People")}
        >
          <Users />
          {active.length}
        </button>
        {owner && session.invite && !closed && (
          <button className="primary invite" onClick={() => open("Invite people")}>
            <UserPlus />
            Invite
          </button>
        )}
        <button title="Incident settings" onClick={() => open("Incident")}>
          <Settings2 />
        </button>
      </header>
      {(error || offline || (pending && !closed) || (!offline && !closed && outbox.length > 0)) && (
        <div className="notice" role="alert" tabIndex={0}>
          {error ||
            (offline
              ? outbox.length > 0
                ? `Disconnected. Showing last known data · ${outbox.length} queued to send on reconnect.`
                : "Disconnected. Showing last known data. Reconnecting…"
              : pending
                ? pending.text || "Urgent update"
                : `Sending ${outbox.length} queued update${outbox.length === 1 ? "" : "s"}…`)}
          {error ? (
            <button aria-label="Dismiss error" onClick={() => report("")}>
              <X />
            </button>
          ) : !offline && pending ? (
            <button onClick={() => send({ kind: "ack", ref: pending.id })}>
              <CheckCheck />
              Acknowledge
            </button>
          ) : (
            !offline &&
            outbox.length > 0 && (
              <button onClick={() => void flushOutbox()}>Retry now</button>
            )
          )}
        </div>
      )}
      <div className="layout">
        <div className={"visual" + (lowBandwidth ? " lowBw" : "")}>
          <MapView
            {...{ center, model, draw, setDraw, points, setPoints, focus, camera }}
            now={current}
            state={source}
            elapsed={duration(current - room.start)}
            demo={!!room.demo}
            select={choose}
            readonly={closed}
            offline={offline}
            finish={() => open("Share " + draw)}
          />
          {lowBandwidth && (
            <div className="bwBar" role="status">
              <span>Low-bandwidth mode · Live video paused to prioritize alerts &amp; updates</span>
              {manualLowBw && (
                <button type="button" onClick={toggleLowBandwidth}>
                  Resume video
                </button>
              )}
            </div>
          )}
          <div className="cameras">
            {sample?.drones?.map((d, i) => {
              const df = droneFreshness(d, sample.at, current, offline, closed);
              const overlay = d.videoEnabled !== undefined
                ? null
                : feedOverlayText(df.video, df.videoAge); 
              return (
                <button key={d.id} className={"camera state-" + df.video} onClick={() => camera(i)}>
                  {lowBandwidth ? (
                    <span className="cameraPaused">
                      Video paused · Low-bandwidth
                      <small>Tap for details &amp; snapshot</small>
                    </span>
                  ) : (
                    <>
                      {d.videoEnabled !== undefined && !closed ? (
                          <LiveVideo drone={d} />
                        ) : d.videoEnabled !== undefined ? (
                          <span>Recording unavailable</span>
                        ) : (
                          <Scene drone={d} />
                        )}
                      <span className="shade" />
                    </>
                  )}
                  <span className="cameraHead">
                    <b>
                      <Drone />
                      {d.id}
                    </b>
                    {d.videoEnabled === undefined && (
                      <span className={"status " + df.video}>
                        {df.video}
                      </span>
                    )}
                    <Maximize2 />
                  </span>
                  {overlay ? (
                    <span className="feedAlert" role="status">
                      {overlay}
                    </span>
                  ) : (
                    !lowBandwidth && (
                      <span className="cross" aria-hidden>
                        ＋
                      </span>
                    )
                  )}
                  <span className="cameraFoot">
                    <span>
                      {d.camera} · {d.videoEnabled !== undefined
                        ? "FlytBase" : "Simulated"}
                    </span>
                    <span className="spacer" />
                    {d.warnings.length ? (
                      <strong className="warning">
                        <TriangleAlert />
                        {d.warnings[0]}
                      </strong>
                    ) : (
                      <span className="metrics">{summarizeTelemetry(d.fields)}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <aside>
          <nav aria-label="Incident views">
            {[...["Map", "Updates", "People", "History"]].map((s, i) => {
              const Icon = [MapIcon, MessagesSquare, Users, History][i];
              return (
                <button
                  aria-current={
                    (window.innerWidth <= 850 ? mobile : tab) === s ? "page" : undefined
                  }
                  key={s}
                  className={
                    "ghost " + (tab === s ? "active " : "") + (mobile === s ? "chosen" : "")
                  }
                  onClick={() => panel(s)}
                >
                  <Icon />
                  {s}
                </button>
              );
            })}
          </nav>
          {tab === "Updates" ? (
            <>
              <div
                className="feed"
                role="log"
                tabIndex={0}
                ref={feed}
                aria-label="Incident updates"
              >
                <div className="started">
                  <Radio />
                  Incident started at {clock(room.start)}
                </div>
                {!closed && (
                  <details
                    className="briefCard"
                    open={briefOpen}
                    onToggle={(e) => setBriefOpen(e.currentTarget.open)}
                  >
                    <summary>
                      Situation brief · {shapes.size} map mark{shapes.size === 1 ? "" : "s"} ·{" "}
                      {urgentMessages.length} urgent · {active.length} active
                    </summary>
                    <div className="briefBody">
                      <div className="briefChips">
                        <span>Elapsed {duration(current - room.start)}</span>
                        <span>
                          {active.length - disconnectedCount} connected
                          {disconnectedCount > 0 ? ` · ${disconnectedCount} disconnected` : ""}
                        </span>
                        {stationaryPeople.length > 0 && (
                          <span>{stationaryPeople.length} motionless 10m+</span>
                        )}
                        {openRequests.length > 0 && (
                          <span>{openRequests.length} open drone req</span>
                        )}
                        {superseded.size > 0 && (
                          <span>{superseded.size} boundary update{superseded.size === 1 ? "" : "s"}</span>
                        )}
                      </div>
                      {activeWarnings.length > 0 && (
                        <div className="briefSection">
                          <b>Drone warnings</b>
                          <ul>
                            {activeWarnings.map((w) => (
                              <li key={w}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {shapes.size > 0 && (
                        <div className="briefSection">
                          <b>Active map marks</b>
                          <div className="briefMarks">
                            {[...shapes.values()].map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                className="ghost tiny"
                                onClick={() => s.points?.[0] && jump(s.points[0])}
                              >
                                <MapPin />
                                {s.text || s.kind}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {urgentMessages.length > 0 && (
                        <div className="briefSection">
                          <b>Urgent orders</b>
                          <ul>
                            {urgentMessages.map((u) => {
                              const count = acks.filter((a) => a.ref === u.id).length;
                              return (
                                <li key={u.id}>
                                  {clock(u.at).slice(0, 5)} · {name(u.actor)}: {u.text}{" "}
                                  <small>({count} ack)</small>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                      {recentMilestones.length > 0 && (
                        <div className="briefSection">
                          <b>Latest activity</b>
                          <ul>
                            {recentMilestones.map((m) => (
                              <li key={m.id}>
                                {clock(m.at).slice(0, 5)} · {name(m.actor)}{" "}
                                {verbs[m.kind] || m.kind}
                                {m.text ? `: ${m.text}` : ""}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </details>
                )}
                {!closed && openRequests.length > 0 && (
                  <section className="requestQueue" aria-label="Open drone requests">
                    <strong>Open drone requests ({openRequests.length})</strong>
                    {openRequests.map((r) => {
                      const targetPoint =
                        r.points?.[0] ||
                        (r.ref ? shapes.get(r.ref)?.points?.[0] : undefined) ||
                        (r.subject ? people.get(r.subject)?.location?.points?.[0] : undefined);
                      const targetLabel = r.subject
                        ? `Tracking ${name(r.subject)}`
                        : r.ref
                          ? byId.get(r.ref)?.text || `Ref #${r.ref}`
                          : r.points?.[0]
                            ? coords(r.points[0])
                            : "Target";
                      const badge =
                        r.status === "requested"
                          ? "Requested"
                          : r.status === "accepted"
                            ? `Accepted${r.assignedDrone ? " · " + r.assignedDrone : ""}`
                            : `On target${r.assignedDrone ? " · " + r.assignedDrone : ""}`;
                      return (
                        <div key={r.id} className="requestCard">
                          <div className="row">
                            <span className={"reqStatus " + r.status}>{badge}</span>
                            <small>{name(r.actor)}</small>
                          </div>
                          <p>
                            <b>{targetLabel}:</b> {r.text}
                          </p>
                          <div className="actions">
                            {targetPoint && (
                              <button type="button" onClick={() => jump(targetPoint)}>
                                <MapPin />
                                Locate
                              </button>
                            )}
                            {r.status === "requested" &&
                              (sample?.drones?.length ? (
                                sample.drones.map((d) => (
                                  <button
                                    key={d.id}
                                    type="button"
                                    onClick={() =>
                                      void send({
                                        kind: "drone_request_status",
                                        ref: r.id,
                                        status: "accepted",
                                        target: d.id,
                                      })
                                    }
                                  >
                                    Accept · {d.id}
                                  </button>
                                ))
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void send({
                                      kind: "drone_request_status",
                                      ref: r.id,
                                      status: "accepted",
                                    })
                                  }
                                >
                                  Accept
                                </button>
                              ))}
                            {r.status === "accepted" && (
                              <button
                                type="button"
                                onClick={() =>
                                  void send({
                                    kind: "drone_request_status",
                                    ref: r.id,
                                    status: "on_target",
                                    target: r.assignedDrone,
                                  })
                                }
                              >
                                On target
                              </button>
                            )}
                            {(r.status === "accepted" || r.status === "on_target") && (
                              <button
                                type="button"
                                onClick={() =>
                                  void send({
                                    kind: "drone_request_status",
                                    ref: r.id,
                                    status: "completed",
                                    target: r.assignedDrone,
                                  })
                                }
                              >
                                Complete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </section>
                )}
                {updates.map((e) => {
                  const receipts = acks.filter((a) => a.ref === e.id);
                  const disconnectedAwaiting =
                    !closed && e.urgent && !offline
                      ? [...people.values()].filter(
                          (p) =>
                            p.actor !== e.actor &&
                            p.at <= e.at &&
                            (!e.to?.length || e.to.includes(p.actor)) &&
                            p.status === "disconnected" &&
                            !receipts.some((a) => a.actor === p.actor) &&
                            !visible.some(
                              (a) => a.actor === p.actor && a.kind === "leave" && a.at <= e.at,
                            ),
                        ).length
                      : 0;
                  return (
                    <article key={e.id} className={e.urgent ? "urgent" : ""}>
                      <span className={"avatar tone" + (e.actor % 5)}>
                        {initials(name(e.actor))}
                      </span>
                      <div className="body">
                        <div className="row">
                          <b dir="auto">{name(e.actor)}</b>
                          <small>{clock(e.at).slice(0, 5)}</small>
                          <button
                            className="ghost tiny"
                            aria-label={"Details for event " + e.id}
                            title="Event details"
                            onClick={() => choose(e.id)}
                          >
                            <Ellipsis />
                          </button>
                        </div>
                        <small>
                          {people.get(e.actor)?.team}
                          {e.to?.length ? " → " + audience(e.to) : ""}
                        </small>
                        {e.ref && (
                          <button className="reference" onClick={() => choose(e.ref!)}>
                            #{e.ref} {byId.get(e.ref)?.text || "Event"}
                          </button>
                        )}
                        {e.kind !== "message" ? (
                          <button className="reference" onClick={() => choose(e.id)}>
                            <MapPin />
                            {marks.includes(e.kind) && e.ref ? "Updated " : ""}
                            {e.kind === "pin"
                              ? "Pin"
                              : e.kind === "area"
                                ? "Area"
                                : e.kind === "line"
                                  ? "Line"
                                  : verbs[e.kind]}{" "}
                            · {e.text || "View details"}
                          </button>
                        ) : (
                          <>
                            <p dir="auto">
                              {e.urgent && <strong>Urgent · </strong>}
                              {e.text}
                            </p>
                            {e.photo && <Photo entry={e} token={session.key} />}
                            {!closed && e.actor !== me && !receipts.some((a) => a.actor === me) && (
                              outbox.some((q) => q.body.kind === "ack" && q.body.ref === e.id) ? (
                                <small className="queuedBadge">Ack queued</small>
                              ) : (
                                <button
                                  className="ghost tiny"
                                  onClick={() => send({ kind: "ack", ref: e.id })}
                                >
                                  <CheckCheck />
                                  Acknowledge
                                </button>
                              )
                            )}
                            {receipts.length > 0 && (
                              <button className="ghost tiny" onClick={() => choose(e.id)}>
                                {receipts.length} acknowledged
                              </button>
                            )}
                            {disconnectedAwaiting > 0 && (
                              <small className="offlineCount">
                                {disconnectedAwaiting} disconnected
                              </small>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
                {!closed &&
                  outbox.map((item) => {
                    const kind = String(item.body.kind);
                    const text =
                      typeof item.body.text === "string"
                        ? item.body.text
                        : kind === "ack" && item.body.ref
                          ? `Acknowledgement for #${String(item.body.ref)}`
                          : verbs[kind] || kind;
                    return (
                      <article key={item.nonce} className="queuedItem">
                        <span className={"avatar tone" + (me % 5)}>{initials(name(me))}</span>
                        <div className="body">
                          <div className="row">
                            <b>{name(me)}</b>
                            <small>{clock(item.queuedAt).slice(0, 5)}</small>
                          </div>
                          <small className="queuedBadge">
                            Queued · will send when connected
                          </small>
                          <p dir="auto">
                            {Boolean(item.body.urgent) && <strong>Urgent · </strong>}
                            {text}
                          </p>
                          <button
                            type="button"
                            className="ghost tiny"
                            onClick={() =>
                              setOutbox((prev) => prev.filter((q) => q.nonce !== item.nonce))
                            }
                          >
                            Cancel
                          </button>
                        </div>
                      </article>
                    );
                  })}
              </div>
              {!closed && (
                <form
                  className="composer"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy) return;
                    if (!draft.trim() && !photo) {
                      report("Write an update or attach a photo.");
                      return;
                    }
                    sending(true);
                    if (
                      await send({
                        kind: "message",
                        text: draft.trim() || undefined,
                        photo,
                        urgent,
                        to,
                        ref: reply,
                      })
                    ) {
                      write("");
                      attach(undefined);
                      alert(false);
                      link(undefined);
                    }
                    sending(false);
                  }}
                >
                  <div className="row">
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => open("Choose recipients")}
                    >
                      <Users />
                      <span className="recipient">{audience(to)}</span>
                      <ChevronDown />
                    </button>
                    <button
                      type="button"
                      aria-pressed={urgent}
                      className="ghost"
                      onClick={() => alert(!urgent)}
                    >
                      <TriangleAlert />
                      Urgent
                    </button>
                  </div>
                  {reply && (
                    <button type="button" onClick={() => link(undefined)}>
                      Remove reference #{reply} <X />
                    </button>
                  )}
                  {photo && (
                    <button type="button" onClick={() => attach(undefined)}>
                      Photo attached <X />
                    </button>
                  )}
                  <div className="quickRow" role="group" aria-label="Quick field updates">
                    {quickPresets.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="ghost"
                        onClick={() => {
                          write(preset.text);
                          updateInput.current?.focus();
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="input">
                    <label title="Add a photo">
                      <Camera />
                      <input
                        type="file"
                        aria-label="Add photo"
                        accept="image/*"
                        capture="environment"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file)
                            try {
                              attach(await compress(file, lowBandwidth));
                            } catch {
                              report("Cannot open this image. Try a JPEG.");
                            }
                        }}
                      />
                    </label>
                    <input
                      ref={updateInput}
                      aria-label="Update"
                      placeholder="Share an update…"
                      maxLength={1200}
                      value={draft}
                      onChange={(e) => write(e.target.value)}
                    />
                    <button className="primary" title="Send update" disabled={busy}>
                      <Send />
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : tab === "People" ? (
            <div className="feed">
              <h2>People ({active.length})</h2>
              {stationaryPeople.length > 0 && (
                <div className="stationaryBanner" role="status">
                  <strong>
                    {stationaryPeople.length} crew motionless for 10+ min
                  </strong>
                  <div className="actions">
                    {stationaryPeople.map((p) => (
                      <button key={p.actor} onClick={() => jump(p.location!.points![0])}>
                        <MapPin />
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!closed && (
                <button
                  onClick={async () => {
                    if (!tracking || (await send({ kind: "stop" }))) track(!tracking);
                  }}
                >
                  <LocateFixed />
                  {tracking ? "Stop sharing location" : "Share my location"}
                </button>
              )}
              {[...people.values()].map((p) => (
                <article key={p.actor}>
                  <span className={"avatar tone" + (p.actor % 5)}>{initials(p.name)}</span>
                  <div className="body">
                    <b>
                      {p.name} {p.actor === me ? "(you)" : ""}
                    </b>
                    <p>
                      {p.team} · {offline ? "connection unknown" : p.status}{" "}
                      {p.role === "simulation" ? "· Simulated" : ""}
                    </p>
                    {p.location ? (
                      <button onClick={() => jump(p.location!.points![0])}>
                        <MapPin />
                        {closed
                          ? "Recorded"
                          : freshness(
                              current - p.location.at,
                              offline || p.status !== "connected",
                            )}{" "}
                        · {clock(p.location.at)}
                      </button>
                    ) : (
                      <small>Location unavailable</small>
                    )}
                    {p.since && p.location && current - p.since > STATIONARY_MS && (
                      <p>Stationary or no movement reported for {duration(current - p.since)}</p>
                    )}
                    {!closed && p.status !== "left" && (
                      <button
                        className="ghost"
                        onClick={() =>
                          openDroneRequest({
                            subject: p.actor,
                            label: p.name || "crew",
                          })
                        }
                      >
                        <Drone />
                        Request overwatch
                      </button>
                    )}
                    {!closed && p.actor !== me && p.status !== "left" && (
                      <button className="ghost" onClick={() => compose(undefined, [p.actor])}>
                        Message
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="feed">
              <h2>{closed ? "Incident review" : "History"}</h2>
              <p>
                Started {new Date(room.start).toLocaleString(navigator.language)}
                {closed && (
                  <>
                    <br />
                    Ended {new Date(room.end!).toLocaleString(navigator.language)}
                  </>
                )}
              </p>
              {closed && (
                <>
                  <label>
                    Replay through {clock(current)}
                    <input
                      type="range"
                      min={0}
                      max={events.length - 1}
                      value={at ?? events.length - 1}
                      onChange={(e) => seek(+e.target.value)}
                    />
                  </label>
                  {milestones.length > 0 && (
                    <div className="milestones" role="group" aria-label="Key moments">
                      <b>Key moments</b>
                      <div className="milestoneRow">
                        {milestones.map((m) => (
                          <button
                            key={m.idx}
                            type="button"
                            aria-pressed={at === m.idx}
                            onClick={() => seek(m.idx)}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button type="button" className="exportBtn" onClick={downloadReport}>
                    <Download />
                    Export summary (.md)
                  </button>
                </>
              )}
              <input
                type="search"
                aria-label="Search history"
                placeholder="Search names, events or times"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <label className="check">
                <input type="checkbox" checked={all} onChange={() => setAll(!all)} />
                Include GPS and drone samples
              </label>
              {history.slice(0, limit).map((e) => (
                <button
                  className="event"
                  key={e.id}
                  onClick={() => {
                    if (closed) seek(events.indexOf(e));
                    choose(e.id);
                  }}
                >
                  <small>
                    {clock(e.at)} · #{e.id}
                  </small>
                  <span>
                    {name(e.actor)} {verbs[e.kind] || e.kind} {e.text}
                  </span>
                  <ChevronRight />
                </button>
              ))}
              {history.length > limit && (
                <button onClick={() => setLimit(limit + 100)}>Load more</button>
              )}
            </div>
          )}
        </aside>
      </div>
      {modal && (
        <Dialog title={modal} close={() => open("")}>
          {error && <p role="alert">{error}</p>}
          {modal === "Incident" && (
            <>
              <h3>{room.title}</h3>
              <p>
                {room.demo ? "Training simulation" : "Incident"} · {coords(center)} · {state}
              </p>
              {owner && !closed && (
                <>
                  {session.invite && (
                    <LinkBox label="Participant link" hash={"join=" + session.invite} />
                  )}
                  <LinkBox
                    label="Private owner link · keep secret"
                    hash={
                      "access=" +
                      session.key +
                      (session.invite
                        ? "&invite=" + session.invite + "&review=" + session.review
                        : "")
                    }
                  />
                  <div className="actions">
                    <button onClick={() => setDraw("move")}>Move incident</button>
                    <button
                      onClick={async () => {
                        if (await send({ kind: room.paused ? "resume" : "pause" })) open("");
                      }}
                    >
                      {room.paused ? "Resume" : "Pause"} simulator
                    </button>
                    <button className="danger" onClick={() => open("End incident")}>
                      End incident
                    </button>
                  </div>
                  {sample?.drones && sample.drones.length > 0 && (
                    <details className="faultControls">
                      <summary>Per-drone fault simulation</summary>
                      {sample.drones.map((d) => {
                        const dfaults = faults.get(d.id) || new Set<string>();
                        const videoFrozen = dfaults.has("video");
                        const disc = dfaults.has("disconnect") || Boolean(d.linkLost);
                        return (
                          <div key={d.id} className="faultRow">
                            <b>
                              {d.id}
                              {dfaults.size > 0 && (
                                <small> ({[...dfaults].join(", ")})</small>
                              )}
                            </b>
                            <div className="actions">
                              <button
                                type="button"
                                onClick={() =>
                                  void send({
                                    kind: "fault",
                                    target: d.id,
                                    scope: videoFrozen ? "clear" : "video",
                                  })
                                }
                              >
                                {videoFrozen ? `Unfreeze ${d.id} video` : `Freeze ${d.id} video`}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void send({
                                    kind: "fault",
                                    target: d.id,
                                    scope: disc ? "clear" : "disconnect",
                                  })
                                }
                              >
                                {disc ? `Restore ${d.id} link` : `Disconnect ${d.id}`}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </details>
                  )}
                </>
              )}
              {closed && session.review && (
                <LinkBox
                  label="Read-only review · includes private messages"
                  hash={"access=" + session.review}
                />
              )}
              {!closed && (
                <div className="actions">
                  <button type="button" onClick={toggleLowBandwidth}>
                    {manualLowBw ? "Disable low-bandwidth mode" : "Enable low-bandwidth mode"}
                  </button>
                  {slowNetwork && !manualLowBw && (
                    <small>Auto-enabled due to slow or constrained network.</small>
                  )}
                </div>
              )}
              {role === "member" && !closed && (
                <button onClick={() => open("Leave incident")}>Leave incident</button>
              )}
              <button onClick={() => open("New incident")}>
                <Plus />
                New incident
              </button>
            </>
          )}
          {modal === "New incident" && (
            <>
              <p>Starting another incident switches this tab. Keep the current link to return.</p>
              <LinkBox
                label="Save current access privately"
                hash={
                  "access=" +
                  session.key +
                  (session.invite ? "&invite=" + session.invite + "&review=" + session.review : "")
                }
              />
              <StartForm onStart={enter} />
            </>
          )}
          {modal === "Invite people" && (
            <>
              <p>
                Anyone with this link can join until the incident ends. Share it only with
                responders. All messages are saved for review.
              </p>
              <LinkBox label="Participant link" hash={"join=" + session.invite} />
            </>
          )}
          {["End incident", "Leave incident"].includes(modal) && (
            <>
              <p>
                {owner
                  ? "Everyone loses live access. The record becomes read-only."
                  : "Your current access will stop. Your contributions stay in the record."}
              </p>
              <button
                className="danger"
                onClick={async () => {
                  if (await send({ kind: owner ? "close" : "leave" })) open("");
                }}
              >
                {modal}
              </button>
            </>
          )}
          {modal === "Choose recipients" && (
            <>
              <p>
                Leave everyone unchecked to broadcast. Reviewers can read all messages after
                closure.
              </p>
              {active
                .filter((p) => p.actor !== me)
                .map((p) => (
                  <label key={p.actor} className="check">
                    <input
                      type="checkbox"
                      checked={to.includes(p.actor)}
                      onChange={(e) =>
                        address(
                          e.target.checked ? [...to, p.actor] : to.filter((x) => x !== p.actor),
                        )
                      }
                    />
                    {p.name} · {p.team} {p.role === "simulation" ? "(simulated)" : ""}
                  </label>
                ))}
              <button className="primary" onClick={() => open("")}>
                Done
              </button>
            </>
          )}
          {modal === "Event details" && entry && details(entry)}
          {modal.startsWith("Share ") && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  await send({
                    kind: draw,
                    text: new FormData(e.currentTarget).get("text"),
                    points,
                    ref: replace,
                  })
                )
                  setDraw("");
              }}
            >
              <label>
                Description
                <input
                  name="text"
                  required
                  maxLength={70}
                  defaultValue={replace ? byId.get(replace)?.text : ""}
                />
              </label>
              <button className="primary">Share with everyone</button>
            </form>
          )}
          {modal === "Request drone" && reqTarget && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const payload: Record<string, unknown> = {
                  kind: "drone_request",
                  text: reqNote.trim(),
                };
                if (reqTarget.ref != null) payload.ref = reqTarget.ref;
                if (reqTarget.subject != null) payload.subject = reqTarget.subject;
                if (reqTarget.points) payload.points = reqTarget.points;
                if (await send(payload)) {
                  setReqTarget(undefined);
                  setReqNote("");
                  setTab("Updates");
                  setMobile("Updates");
                  open("");
                }
              }}
            >
              <p>
                Target: <b>{reqTarget.label}</b>
              </p>
              <label>
                What should the drone team look for?
                <input
                  required
                  maxLength={1200}
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                />
              </label>
              <button className="primary">Send drone request</button>
            </form>
          )}
          {modal === "Drone details" && drone && frame && (() => {
            const df = droneFreshness(drone, frame.at, current, offline, closed);
            const modalVideo = frozen ? "Recorded" : df.video;
            const modalTelemetry = frozen ? "Recorded" : df.telemetry;
            const modalOverlay = drone.videoEnabled !== undefined
              ? null
              : feedOverlayText(modalVideo, df.videoAge);
            const telemetryEntries = Object.entries(drone.fields || {});
            const showSnapshot =
              !lowBandwidth || Boolean(frozen) || loadedSnapshots[drone.id] === frame.id;
            return (
              <>
                <h3>
                  {drone.id} · {drone.camera} · {drone.videoEnabled !== undefined ? "FlytBase" : "Simulation"}
                </h3>
                <div className={"preview state-" + modalVideo}>
                  {showSnapshot ? (
                    drone.videoEnabled !== undefined ? (
                      closed || frozen || at !== undefined ? (
                        <span>Recording unavailable</span>
                      ) : lowBandwidth ? (
                        <span>Video paused · Low-bandwidth mode</span>
                      ) : (
                        <LiveVideo drone={drone} />
                      )
                    ) : (
                      <Scene drone={drone} />
                    )
                  ) : (
                    <div className="snapshotPrompt">
                      <span>Video paused · Low-bandwidth mode</span>
                      <button
                        type="button"
                        onClick={() =>
                          setLoadedSnapshots((prev) => ({ ...prev, [drone.id]: frame.id }))
                        }
                      >
                        Load snapshot
                      </button>
                    </div>
                  )}
                  {drone.videoEnabled === undefined && (
                    <span className={"status " + modalVideo}>
                      {modalVideo}
                    </span>
                  )}
                  {modalOverlay && showSnapshot && (
                    <span className="feedAlert" role="status">
                      {modalOverlay}
                    </span>
                  )}
                </div>
                <p>
                  {drone.videoEnabled === undefined
                    ? `Video: ${modalVideo} (${df.videoAge}s ago) · `
                    : "FlytBase WebRTC · "}
                  Telemetry: {modalTelemetry} (
                  {df.telemetryAge}s ago) · {clock(frame.at)}
                </p>
                <b>
                  {drone.state} · {drone.heading}° · {drone.warnings.join(", ") || "No warnings"}
                </b>
                <dl>
                  {telemetryEntries.length ? (
                    telemetryEntries.map(([k, v]) => {
                      const formatted = formatField(v);
                      return (
                        <div className="row" key={k}>
                          <dt>{k}</dt>
                          <dd className={formatted === "Unavailable" ? "fieldUnavailable" : undefined}>
                            {formatted}
                          </dd>
                        </div>
                      );
                    })
                  ) : (
                    <p>No telemetry fields reported</p>
                  )}
                </dl>
                <button onClick={() => jump(drone.point)}>
                  <MapPin />
                  {coords(drone.point)}
                </button>
                {!closed && drone.videoEnabled === undefined && (
                  <button onClick={() => freeze(frozen ? undefined : sample)}>
                    {frozen ? "Return to feed" : "Freeze frame"}
                  </button>
                )}
                {!closed && (
                  <button
                    onClick={() => {
                      compose(frame.id);
                      write(drone.id + " · ");
                    }}
                  >
                    {drone.videoEnabled !== undefined
                      ? "Reference telemetry"
                      : "Reference this frame"}
                  </button>
                )}
              </>
            );
          })()}
        </Dialog>
      )}
    </main>
  );
}
