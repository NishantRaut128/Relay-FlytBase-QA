import { useEffect, useRef } from "react";
import type { DroneData } from "./core";
// Reproducible camera frames can be reconstructed from the recorded simulator clock.
export function Scene({ drone }: { drone: DroneData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    let seed = 731;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const thermal = drone.camera === "Thermal";
    const heat = (v: number) =>
      thermal ? `hsl(${250 + v * 165} 83% ${14 + v * 64}%)` : `hsl(206 9% ${15 + v * 58}%)`;
    c.fillStyle = heat(0.22);
    c.fillRect(0, 0, 800, 400);
    c.save();
    c.translate(400 + 20 * Math.sin(drone.frame / 80), 200);
    c.scale(1, 0.68);
    c.rotate(thermal ? 0.38 : -0.34);
    for (let i = 0; i < 12000; i++) {
      c.fillStyle = heat(rand() * 0.34);
      c.fillRect(rand() * 1300 - 650, rand() * 1100 - 550, rand() * 8, 3);
    }
    for (let x = -700; x < 700; x += 200)
      for (let y = -520; y < 520; y += 135) {
        const a = x + 18,
          b = y + 10;
        if (x === 100 || x === -500) {
          for (let k = 0; k < 2; k++) {
            const px = a + 40 + k * 84;
            for (let h = 35; h >= 0; h--) {
              c.fillStyle = heat(h === 0 ? 0.66 : 0.18);
              c.beginPath();
              c.arc(px + h * 0.38, b + 44 + h, 38, 0, 7);
              c.fill();
            }
            c.strokeStyle = heat(0.32);
            c.beginPath();
            c.arc(px, b + 44, 35, 0, 7);
            c.stroke();
          }
        } else {
          c.fillStyle = heat(0.05);
          c.fillRect(a + 14, b + 23, 158, 92);
          c.fillStyle = heat(0.19);
          c.fillRect(a, b, 160, 110);
          const tone = 0.36 + rand() * 0.38;
          for (let j = 0; j < 90; j++) {
            c.fillStyle = heat(tone + rand() * 0.09 - (j > 45 ? 0.14 : 0));
            c.fillRect(a, b + j, 160, 1);
          }
          for (let j = 0; j < 9; j++) {
            c.fillStyle = heat(0.25);
            c.fillRect(a + 8 + j * 17, b + 18, 6, 9);
            c.fillStyle = heat(0.85);
            c.fillRect(a + 6 + j * 17, b + 16, 6, 8);
          }
        }
      }
    c.restore();
    seed = drone.frame + 81;
    for (let i = 0; i < 460; i++) {
      const t = rand(),
        x = 385 + 190 * t + (rand() - 0.5) * (100 + t * 206),
        y = 210 - 270 * t + rand() * 55,
        r = 12 + rand() * 34 + t * 67;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const l = Math.floor(28 + rand() * 82);
      g.addColorStop(0, thermal ? "rgba(215,40,93,.33)" : `rgba(${l + 5},${l},${l - 6},.63)`);
      g.addColorStop(1, "transparent");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 125; i++) {
      const x = 290 + rand() * 170,
        y = 235 - 50 * rand() - 40 * Math.sin(((x - 290) / 170) * Math.PI),
        r = rand() * 25 + 7;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,114,8,.84)");
      g.addColorStop(1, "rgba(255,42,0,0)");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    c.globalCompositeOperation = "source-over";
  }, [drone]);
  return (
    <canvas aria-label={drone.camera + " simulated camera"} width="800" height="400" ref={ref} />
  );
}
