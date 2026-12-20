
import socketio
import threading
import time


class FlytBaseSimulator:

    def __init__(self):
        self.sio = socketio.Client(reconnection=True)
        self.data = {}
        self.lock = threading.RLock()

        self.sio.on("connect", self.on_connect)
        self.sio.on("devices", self.on_devices)
        self.sio.on("*", self.on_telemetry)

    def on_connect(self):
        print("Connected to FlytBase simulator")
        self.sio.emit("Subscribe", {"topic": "devices"})

    def on_devices(self, devices):
        attributes = [
            "global_position",
            "battery",
            "attitude",
            "flight_status",
            "heartbeat",
            "video",
            "alerts"
        ]

        with self.lock:
            ids = {
                d["id"] for d in devices
                if d["type"] == "drone"
            }

            for key in list(self.data):
                if key not in ids:
                    del self.data[key]

            for drone in ids:
                self.data.setdefault(drone, {})

                for attr in attributes:
                    topic = f"flytbase/{drone}/telemetry/{attr}"
                    self.sio.emit("Subscribe", {"topic": topic})

    def on_telemetry(self, event, payload):
        parts = event.split("/")

        if len(parts) != 4 or parts[2] != "telemetry":
            return

        drone = parts[1]
        attr = parts[3]

        with self.lock:
            if drone in self.data:
                self.data[drone][attr] = payload
                self.data[drone][attr + "_at"] = int(
                    time.time() * 1000
                )

    def start(self):
        def connect_loop():
            while True:
                try:
                    if not self.sio.connected:
                        self.sio.connect(
                            "http://localhost:4000",
                            auth={"org-id": "flytbase"}
                        )
                    self.sio.wait()
                except Exception as e:
                    print("FlytBase connection:", e)

                time.sleep(3)

        threading.Thread(
            target=connect_loop,
            daemon=True
        ).start()

    def sample(self, center, seconds):
        drones = []

        with self.lock:
            for drone_id, d in self.data.items():

                position = d.get("global_position", {})
                p = position.get("position", {})

                if "latitude" not in p:
                    continue

                battery = d.get("battery", {})
                attitude = d.get("attitude", {})
                flight = d.get("flight_status", {})
                video = d.get("video", {})
                heartbeat = d.get("heartbeat", {})

                received = d.get("global_position_at", 0)
                timestamp = position.get("timestamp", received)

                fields = {
                    "Altitude": f"{p.get('height', 0)} m",
                    "Battery": f"{battery.get('percent', '—')}%",
                    "Speed": f"{position.get('speed', {}).get('horizontal', 0)} m/s",
                    "Satellites": p.get("gps_satellites", "—")
                }

                drones.append({
                    "id": drone_id,
                    "camera": "Optical",
                    "point": [
                        p["latitude"],
                        p["longitude"]
                    ],
                    "heading": attitude.get("yaw", 0),
                    "fields": fields,
                    "state": flight.get("flight_status", "Unknown"),
                    "warnings": [],
                    "frame": 0,
                    "videoUrl": video.get("url"),
                    "videoEnabled": video.get("enabled", False),
                    "positionAt": timestamp,
                    "telemetryAt": d.get("battery_at", received),
                    "linkLost": (
                        not self.sio.connected
                        or heartbeat.get("connected") is False
                    )
                })

        return drones
