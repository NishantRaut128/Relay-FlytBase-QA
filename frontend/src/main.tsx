import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Brand, StartForm } from "./Onboarding";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "leaflet/dist/leaflet.css";
import "./style.css";
import { api, center, type Session, type Snapshot, type Entry } from "./core";
import { Workspace } from "./Workspace";

const fragment = new URLSearchParams(location.hash.slice(1));
window.addEventListener("hashchange", () => {
  if (/^#(access|join)=/.test(location.hash)) location.reload();
});
const invitation = fragment.get("join");
const access = fragment.get("access");
if (location.hash) history.replaceState(null, "", location.pathname);
function App() {
  const [session, setSession] = useState<Session | null>(() =>
    invitation
      ? null
      : access
        ? {
            key: access,
            invite: fragment.get("invite") || undefined,
            review: fragment.get("review") || undefined,
          }
        : JSON.parse(sessionStorage.getItem("relay") || "null"),
  );
  const [error, setError] = useState(""),
    [data, setData] = useState<Snapshot>(),
    [lost, setLost] = useState(false),
    [slowNetwork, setSlowNetwork] = useState(false),
    [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const boot = useRef(false);
  const syncNowRef = useRef<() => void>(() => {});
  function enter(s: Session) {
    sessionStorage.setItem("relay", JSON.stringify(s));
    setSession(s);
    setData(undefined);
    setError("");
    setLost(false);
    setSlowNetwork(false);
  }
  useEffect(() => {
    if (!session) {
      if (!invitation && !boot.current) {
        boot.current = true;
        api("start", "", {
          name: "Jordan Lee",
          team: "Incident lead",
          title: "Warehouse Fire",
          center,
          demo: true,
        })
          .then(enter)
          .catch(() => setError("Could not reach the server."));
      }
      return;
    }
    sessionStorage.setItem("relay", JSON.stringify(session));
    const BACKOFF = [1750, 3000, 5000, 8000];
    let alive = true,
      timer: number,
      cursor = 0,
      events: Entry[] = [],
      last = 0,
      closed = false,
      reviewing = false,
      failures = 0,
      slowStreak = 0,
      inFlight = false;
    const poll = async () => {
      if (!alive || closed || inFlight) return;
      inFlight = true;
      let wait = 1750;
      try {
        const sent = Date.now();
        const res: Snapshot = await api("sync?compact=true&after=" + cursor, session.key);
        if (!alive) return;
        last = Date.now();
        const rtt = last - sent;
        failures = 0;
        const conn = (
          navigator as Navigator & {
            connection?: { saveData?: boolean; effectiveType?: string };
          }
        ).connection;
        if (
          conn?.saveData ||
          conn?.effectiveType === "2g" ||
          conn?.effectiveType === "slow-2g"
        ) {
          setSlowNetwork(true);
        } else if (rtt > 2500) {
          slowStreak += 1;
          if (slowStreak >= 2) setSlowNetwork(true);
        } else if (rtt < 1500) {
          slowStreak = 0;
          setSlowNetwork(false);
        }
        if (res.room.end && !reviewing) {
          reviewing = true;
          if (cursor) {
            cursor = 0;
            events = [];
            wait = 0;
            return;
          }
        }
        cursor = res.cursor;
        if (res.events.length) events = events.concat(res.events);
        if (res.more) {
          wait = 0;
          return;
        }
        closed = !!res.room.end;
        const delta = res.now - sent;
        setOffset(delta);
        setNow(last + delta);
        setLost(false);
        setData({ ...res, events });
      } catch (e) {
        if (!alive) return;
        if ([403, 410].includes((e as { status: number }).status || 0)) {
          closed = true;
          setData(undefined);
          sessionStorage.removeItem("relay");
          setError("Access ended or this link is invalid.");
        } else {
          failures += 1;
          wait = BACKOFF[Math.min(failures, BACKOFF.length - 1)];
          setLost(true);
        }
      } finally {
        inFlight = false;
        if (alive && !closed) timer = window.setTimeout(poll, wait);
      }
    };
    const triggerSync = () => {
      if (!alive || closed || inFlight) return;
      clearTimeout(timer);
      void poll();
    };
    syncNowRef.current = triggerSync;
    const onOnline = () => triggerSync();
    const onOffline = () => setLost(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    poll();
    const interval = setInterval(() => {
      if (!closed && last && Date.now() - last > 12000) setLost(true);
    }, 1000);
    return () => {
      alive = false;
      syncNowRef.current = () => {};
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [session]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [offset]);
  if (session && data && !error)
    return (
      <Workspace
        key={session.key}
        {...{ data, session, enter, lost, now, slowNetwork }}
        syncNow={() => syncNowRef.current()}
      />
    );
  return (
    <main className="landing">
      <section>
        <Brand />
        {error ? (
          <>
            <p>{error}</p>
            <button onClick={() => location.reload()}>Reload</button>
          </>
        ) : invitation && !session ? (
          <>
            <h2>Join incident</h2>
            <p>Your name, messages and shared locations are recorded for incident review.</p>
            <StartForm join={invitation} onStart={enter} />
          </>
        ) : (
          <p>{lost ? "Disconnected · retrying…" : "Connecting to incident…"}</p>
        )}
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
