import socketio

sio = socketio.Client()

@sio.event
def connect():
    print("Connected to FlytBase")

    sio.emit("Subscribe", {"topic": "devices"})

    sio.emit("Subscribe", {
        "topic": "flytbase/drone-1/telemetry/global_position"
    })

@sio.on("devices")
def devices(data):
    print("DEVICES:", data)

@sio.on("flytbase/drone-1/telemetry/global_position")
def position(data):
    print("POSITION:", data)

sio.connect(
    "http://localhost:4000",
    auth={"org-id": "flytbase"}
)

sio.wait()