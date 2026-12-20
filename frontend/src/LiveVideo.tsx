
import { useEffect, useRef, useState } from "react";
import { playWhep, type WhepState } from "./whep";
import type { DroneData } from "./core";

export function LiveVideo({ drone }: { drone: DroneData }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<WhepState>("connecting");

  const enabled = drone.videoEnabled === true && !!drone.videoUrl;

  useEffect(() => {
    const video = ref.current;

    if (!enabled || !video || !drone.videoUrl) return;

    return playWhep(drone.videoUrl, video, setState);
  }, [enabled, drone.videoUrl]);

  return (
    <div style={{
      position: "absolute",
      inset: 0,
      background: "#111"
    }}>
      {enabled && (
        <video
          ref={ref}
          autoPlay
          muted
          playsInline
          data-state={state}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover"
          }}
        />
      )}

      <span style={{
        position: "absolute",
        bottom: "30px",
        left: "10px",
        background: "#111d",
        color: state === "playing" && enabled
          ? "#86efac" : "#fbbf24",
        padding: "4px 8px",
        borderRadius: "5px",
        fontSize: "12px"
      }}>
        {!enabled ? "Video off" :
          state === "playing" ? "Stream connected" : state}
      </span>
    </div>
  );
}
