import { useState } from "react";
import { RadioTower, Plus } from "lucide-react";
import { api, center, type Session } from "./core";

export function Brand() {
  return (
    <strong className="brand">
      <RadioTower />
      Relay
    </strong>
  );
}
export function StartForm({ join, onStart }: { join?: string; onStart: (s: Session) => void }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        try {
          onStart(
            await api(join ? "join" : "start", join, {
              name: fields.name,
              team: fields.team,
              ...(!join
                ? { title: fields.title, center: [Number(fields.lat), Number(fields.lng)] }
                : {}),
            }),
          );
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      {!join && (
        <label>
          Incident name
          <input name="title" maxLength={70} required placeholder="Warehouse fire" />
        </label>
      )}
      <label>
        Your name
        <input name="name" maxLength={70} required />
      </label>
      <label>
        Team or responsibility
        <input name="team" maxLength={70} required placeholder="Drone pilot" />
      </label>
      {!join && (
        <>
          <div className="row">
            {["Latitude", "Longitude"].map((v, i) => (
              <label key={v}>
                {v}
                <input
                  required
                  name={i ? "lng" : "lat"}
                  type="number"
                  min={i ? -180 : -85}
                  max={i ? 180 : 85}
                  step="any"
                  defaultValue={center[i]}
                />
              </label>
            ))}
          </div>
          <p>
            Uses OpenStreetMap tiles and two simulated drones. Save your owner link before leaving
            this tab.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>
        <Plus />
        {join ? "Join incident" : "Start incident"}
      </button>
    </form>
  );
}
