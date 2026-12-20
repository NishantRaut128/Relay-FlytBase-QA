import base64
import io
import unicodedata
from typing import Annotated, Literal

from PIL import Image, ImageOps
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator


def clean(value):
    value = unicodedata.normalize("NFC", value.strip())
    if not value or any(
        unicodedata.category(c) in ("Cc", "Cs", "Cf") and c != "\n" for c in value
    ):
        raise ValueError("Invalid text")
    return value


Label = Annotated[str, Field(max_length=70), AfterValidator(clean)]
Point = tuple[
    Annotated[float, Field(ge=-85, le=85)], Annotated[float, Field(ge=-180, le=180)]
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: Label
    team: Label


class Start(Input):
    title: Label
    center: Point
    demo: bool = False


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    kind: Literal[
        "message",
        "pin",
        "line",
        "area",
        "move",
        "remove",
        "ack",
        "position",
        "stop",
        "leave",
        "close",
        "pause",
        "resume",
        "fault",
        "drone_request",
        "drone_request_status",
    ]
    nonce: str = Field(pattern=r"^[a-zA-Z0-9-]{8,64}$")
    text: Annotated[str, Field(max_length=1200), AfterValidator(clean)] | None = None
    points: list[Point] = Field(default_factory=list, max_length=50)
    to: list[int] = Field(default_factory=list, max_length=64)
    ref: int | None = Field(default=None, gt=0, le=2**53)
    target: Label | None = None
    scope: Literal["video", "telemetry", "disconnect", "clear"] | None = None
    status: Literal["accepted", "on_target", "completed", "declined"] | None = None
    subject: int | None = Field(default=None, gt=0, le=2**53)
    urgent: bool = False
    photo: str | None = Field(None, max_length=1500000)
    accuracy: float | None = Field(None, ge=0, le=100000)

    @field_validator("photo")
    @classmethod
    def sanitize(cls, value):
        if not value:
            return None
        try:
            with Image.open(
                io.BytesIO(base64.b64decode(value, validate=True)),
                formats=["JPEG", "PNG", "WEBP"],
            ) as im:
                if im.width * im.height > 8000000:
                    raise ValueError()
                out = io.BytesIO()
                img = ImageOps.exif_transpose(im).convert("RGB")
                img.thumbnail((1280, 1280))
                img.save(out, "JPEG", quality=80)
                return base64.b64encode(out.getvalue()).decode()
        except Exception as exc:
            raise ValueError("Invalid image") from exc
