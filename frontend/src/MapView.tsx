import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Drone,
  Flame,
  MapPin,
  Plus,
  Minus,
  LocateFixed,
  Triangle,
  Waypoints,
  Undo2,
  Check,
  X,
  Layers,
} from "lucide-react";
import { site } from "./site";
import {
  STATIONARY_MS,
  droneFreshness,
  freshness,
  initials,
  type Point,
  type Summary,
} from "./core";
const localMap = site();
type Props = {
  elapsed: string;
  center: Point;
  demo: boolean;
  model: Summary;
  state: string;
  draw: string;
  setDraw: (s: string) => void;
  focus?: Point;
  points: Point[];
  setPoints: (p: Point[]) => void;
  finish: () => void;
  select: (id: number) => void;
  camera: (index: number) => void;
  readonly: boolean;
  offline?: boolean;
  now: number;
};
export function MapView({
  elapsed,
  center,
  demo,
  model,
  state,
  draw,
  setDraw,
  focus,
  points,
  setPoints,
  finish,
  select,
  camera,
  readonly,
  offline = false,
  now,
}: Props) {
  const node = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
  const [labels, toggle] = useState(true),
    [failed, fail] = useState(false);
  const origin = useRef(center).current;
  const centerRef = useRef(center);
  centerRef.current = center;
  const centerKey = `${center[0]},${center[1]}`;
  const lastFocus = useRef<string | null>(null);
  const handlers = useRef({ select, camera, setPoints });
  handlers.current = { select, camera, setPoints };
  const visiblePeople = [...model.people.values()]
    .filter((p) => p.location && p.status !== "left")
    .map((p) => {
      const gps =
        state === "Recorded"
          ? "Recorded"
          : freshness(now - p.location!.at, p.status !== "connected" || state === "Disconnected");
      const stationary = Boolean(p.since && now - p.since > STATIONARY_MS);
      return { p, gps, stationary };
    });
  const peopleKey = visiblePeople
    .map(({ p, gps, stationary }) => {
      const last = p.trail?.[p.trail.length - 1];
      return `${p.actor}:${p.location!.id}:${p.name}:${p.status}:${gps}:${stationary ? 1 : 0}:${p.trail?.length || 0}:${last ? last[0] + "," + last[1] : ""}`;
    })
    .join("|");
  const peopleRef = useRef(visiblePeople);
  peopleRef.current = visiblePeople;
  const visibleDrones = (model.sample?.drones || []).map((d, i) => ({
    d,
    i,
    df: droneFreshness(d, model.sample!.at, now, offline, readonly),
  }));
  const dronesKey = visibleDrones
    .map(
      ({ d, df }) =>
        `${d.id}:${d.point[0]},${d.point[1]}:${d.heading}:${df.video}:${df.telemetry}:${d.linkLost ? 1 : 0}`,
    )
    .join("|");
  const dronesRef = useRef(visibleDrones);
  dronesRef.current = visibleDrones;
  const activeRequests = [...model.requests.values()]
    .filter((r) => ["requested", "accepted", "on_target"].includes(r.status))
    .map((r) => {
      const point =
        r.points?.[0] ||
        (r.ref ? model.shapes.get(r.ref)?.points?.[0] : undefined) ||
        (r.subject ? model.people.get(r.subject)?.location?.points?.[0] : undefined);
      return point ? { r, point } : null;
    })
    .filter((x): x is { r: (typeof model.requests extends Map<number, infer V> ? V : never); point: Point } => x !== null);
  const requestsKey = activeRequests
    .map(({ r, point }) => `${r.id}:${r.status}:${r.assignedDrone || ""}:${point[0]},${point[1]}`)
    .join("|");
  const requestsRef = useRef(activeRequests);
  requestsRef.current = activeRequests;
  useEffect(() => {
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const m = (map.current = L.map(node.current!, {
      zoomAnimation: motion,
      fadeAnimation: motion,
      markerZoomAnimation: motion,
      inertia: motion,
      zoomControl: false,
      attributionControl: !demo,
      zoomSnap: 0.25,
      maxZoom: 20,
      minZoom: demo ? 16 : 2,
      doubleClickZoom: false,
    }).setView(origin, window.innerWidth < 600 ? 16.5 : 17.5));
    if (demo) {
      const dy = 600 / 111320,
        dx = 800 / (111320 * Math.cos((origin[0] * Math.PI) / 180));
      const bounds = L.latLngBounds(
        [origin[0] - dy, origin[1] - dx],
        [origin[0] + dy, origin[1] + dx],
      );
      L.imageOverlay(localMap, bounds).addTo(m);
      m.setMaxBounds(bounds.pad(0.1));
    } else
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxNativeZoom: 19,
        maxZoom: 20,
        attribution: '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
      })
        .on("tileerror", () => fail(true))
        .addTo(m);
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(node.current!);
    return () => {
      resize.disconnect();
      m.remove();
    };
  }, [origin, demo]);
  useEffect(() => {
    if (focus)
      map.current?.panTo(focus, {
        animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
  }, [focus]);
  useEffect(() => {
    const m = map.current!;
    const click = (e: L.LeafletMouseEvent) => {
      if (draw)
        handlers.current.setPoints([
          ...(draw === "pin" || draw === "move" ? [] : points),
          [e.latlng.lat, e.latlng.lng],
        ]);
    };
    m.on("click", click);
    return () => {
      m.off("click", click);
    };
  }, [draw, points]);
  function renderMarker(
    group: L.LayerGroup,
    point: Point,
    html: React.ReactNode,
    action: () => void,
    title: string,
    z = 10,
  ) {
    const focused = lastFocus.current;
    const marker = L.marker(point, {
      keyboard: !draw,
      interactive: !draw,
      title,
      alt: title,
      zIndexOffset: z,
      icon: L.divIcon({
        html: renderToStaticMarkup(html),
        className: "symbol",
        iconSize: [0, 0],
      }),
    }).addTo(group);
    const el = marker.getElement()!;
    el.setAttribute("aria-label", title);
    const key = title.split(" · ").slice(0, -1).join(" · ") || title;
    el.setAttribute("data-map-key", key);
    if (focused === key) el.focus({ preventScroll: true });
    marker.on("click", action);
    el.onkeydown = (event) => {
      if (!draw && ["Enter", " "].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        action();
      }
    };
  }
  useEffect(() => {
    const m = map.current!;
    const group = L.layerGroup().addTo(m);

    renderMarker(
      group,
      centerRef.current,
      <span className="fire">
        <Flame fill="currentColor" />
      </span>,
      () => m.panTo(centerRef.current),
      "Incident center",
      300,
    );

    return () => {
      const activeKey = document.activeElement?.getAttribute("data-map-key");

      if (activeKey === "Incident center") {
        lastFocus.current = activeKey;
      }

      group.remove();
    };
  }, [centerKey, draw, origin, demo]);
  useEffect(() => {
    const m = map.current!,
      group = L.layerGroup().addTo(m);
    const route = (p: Point[], kind: string, color: string, action?: () => void) => {
      const options = {
        color,
        weight: 2,
        dashArray: "7 5",
        fillOpacity: 0.15,
        interactive: !!action && !draw,
      };
      const layer = kind === "area" ? L.polygon(p, options) : L.polyline(p, options);
      layer.addTo(group);
      if (action) layer.on("click", action);
    };
    for (const old of model.superseded.values()) {
      if (!model.shapes.has(old.replacedBy) || old.kind === "pin" || !old.points?.length) continue;
      const options = {
        color: "#6b7280",
        weight: 1.5,
        dashArray: "4 6",
        fillOpacity: 0.04,
        interactive: false,
        className: "supersededShape",
      };
      const layer = old.kind === "area" ? L.polygon(old.points, options) : L.polyline(old.points, options);
      layer.addTo(group);
    }
    for (const e of model.shapes.values()) {
      const p = e.points!,
        pin = e.kind === "pin";
      if (!pin) route(p, e.kind, "#ca5128", () => handlers.current.select(e.id));
      const anchor: Point = pin ? p[0] : [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
      renderMarker(
        group,
        anchor,
        <span className={pin ? "point" : "zone"}>
          {pin && <MapPin size={17} />}
          {labels && e.text}
        </span>,
        () => handlers.current.select(e.id),
        e.text!,
        200,
      );
    }
  
    dronesRef.current.forEach(({ d, i, df }) => {
      const pts: Point[] = [d.point];
      for (let a = -22; a <= 22; a += 2) {
        const rad = ((d.heading + a) * Math.PI) / 180;
        pts.push([d.point[0] + Math.cos(rad) * 0.0012, d.point[1] + Math.sin(rad) * 0.00127]);
      }
      L.polygon(pts, {
        interactive: false,
        stroke: false,
        fillColor: df.telemetry === "Live" ? "#267f65" : "#9ba4ad",
        fillOpacity: 0.24,
      }).addTo(group);
      renderMarker(
        group,
        d.point,
        <span className={"air " + df.overall + (i ? " right" : " left")}>
          <Drone size={22} />
          {labels && (
            <b>
              <span>{d.id}</span>
              <small>{i + 1}</small>
            </b>
          )}
        </span>,
        () => handlers.current.camera(i),
        d.id + " · " + df.overall,
        500,
      );
    });
    for (const { r, point } of requestsRef.current) {
      renderMarker(
        group,
        point,
        <span className="reqPin">
          <Drone size={14} />
          {labels && <span>{r.assignedDrone || "REQ"}</span>}
        </span>,
        () => handlers.current.select(r.id),
        `Drone request #${r.id} · ${r.status}`,
        350,
      );
    }
    if (points.length) {
      route(points, draw, "#6feaff");
      points.forEach((p) =>
        L.circleMarker(p, { radius: 5, color: "white", interactive: false }).addTo(group),
      );
    }
    return () => {
      const activeKey = document.activeElement?.getAttribute("data-map-key");
      if (activeKey) lastFocus.current = activeKey;
      group.remove();
    };
  }, [model, centerKey, dronesKey, requestsKey, labels, draw, points]);
  useEffect(() => {
    const m = map.current!,
      group = L.layerGroup().addTo(m);
    for (const { p, gps, stationary } of peopleRef.current) {
      if (p.trail && p.trail.length >= 2) {
        L.polyline(p.trail, {
          color: "#267f65",
          weight: 2.5,
          opacity: 0.6,
          dashArray: "3 5",
          interactive: false,
        }).addTo(group);
      }
      const off = gps !== "Live" && gps !== "Recorded";
      const badge = off ? gps : stationary ? "Still" : "";
      renderMarker(
        group,
        p.location!.points![0],
        <span className={"person tone" + (p.actor % 5) + (off ? " off" : stationary ? " stationary" : "")}>
          {initials(p.name)}
          {badge && <em>{badge}</em>}
        </span>,
        () => handlers.current.select(p.location!.id),
        initials(p.name) + " · " + p.name + " · " + (off ? gps : stationary ? "Stationary" : gps),
        400,
      );
    }
    return () => {
      const activeKey = document.activeElement?.getAttribute("data-map-key");
      if (activeKey) lastFocus.current = activeKey;
      group.remove();
    };
  }, [peopleKey, labels, draw]);
  return (
    <section className={"map " + (draw ? "drawing" : "")}>
      <div
        className="mapNode"
        aria-label="Incident map. Use arrow keys to pan."
        role="region"
        ref={node}
      />
      {draw && (
        <span className="aim" aria-hidden>
          +
        </span>
      )}
      <div className="stack">
        <button title="Toggle labels" onClick={() => toggle(!labels)}>
          <Layers />
        </button>
        <button title="Zoom in" onClick={() => map.current?.zoomIn(0.5)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => map.current?.zoomOut(0.5)}>
          <Minus />
        </button>
        <button
          title="Recenter"
          onClick={() => map.current?.setView(center, window.innerWidth < 600 ? 16.5 : 17.5)}
        >
          <LocateFixed />
        </button>
      </div>
      <div className="mapTitle">
        {demo ? "Training site" : failed ? "Map tiles unavailable" : "Incident map"} · {state}
        <span className="elapsed"> · {elapsed}</span>
      </div>
      {!readonly && (
        <div className="tools">
          {draw ? (
            <>
              <button
                title="Add map center"
                onClick={() => {
                  const c = map.current!.getCenter();
                  setPoints([...(draw === "pin" || draw === "move" ? [] : points), [c.lat, c.lng]]);
                }}
              >
                + {draw} ({points.length})
              </button>
              <button title="Undo" onClick={() => setPoints(points.slice(0, -1))}>
                <Undo2 />
              </button>
              <button title="Cancel drawing" onClick={() => setDraw("")}>
                <X />
              </button>
              <button
                title="Finish drawing"
                disabled={points.length < (draw === "area" ? 3 : draw === "line" ? 2 : 1)}
                onClick={finish}
              >
                <Check />
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setDraw("pin")}>
                <MapPin /> Pin
              </button>
              <button onClick={() => setDraw("line")}>
                <Waypoints /> Line
              </button>
              <button onClick={() => setDraw("area")}>
                <Triangle /> Area
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
