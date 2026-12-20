"""The adapter boundary for the local training environment."""

import math
from typing import Protocol


class Simulator(Protocol):
    def sample(self, center: list[float], seconds: int) -> list[dict]: ...


def offset(center, x, y):
    return [
        center[0] - y / 111320,
        center[1] + x / (111320 * math.cos(math.radians(center[0]))),
    ]


class TrainingSimulator:
    def sample(self, center, seconds):
        drones = []
        for i in range(2):
            angle = seconds / 90 + i * math.pi
            x, y = (
                (1 if i else -1) * 135 + 30 * math.sin(angle),
                (-1 if not i else 1) * 90 + 25 * math.cos(angle),
            )
            battery = max(12, (86 - i * 22) - seconds // 45)
            fields = {
                "Altitude": f"{92 + i * 24 + round(math.sin(angle) * 3)} m",
                "Battery": f"{battery}%",
                "Speed": f"{0.32 + 0.04 * math.cos(angle):.2f} m/s",
            }
            fields.update(
                {"Peak temp": "327 °C", "Palette": "Iron"}
                if i
                else {"Optical zoom": "3×", "Satellites": 18}
            )
            drones.append(
                {
                    "id": f"Atlas 0{i + 1}",
                    "camera": "Thermal" if i else "Optical",
                    "point": offset(center, x, y),
                    "heading": round(math.degrees(math.atan2(-x, y))) % 360,
                    "fields": fields,
                    "state": "In flight",
                    "warnings": ["Low battery · return expected"]
                    if battery <= 25
                    else [],
                    "frame": seconds,
                }
            )
        return drones
