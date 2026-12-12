from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator


class ExtractRequest(BaseModel):
    url: str


class ExtractResponse(BaseModel):
    video_id: str
    title: str
    thumbnail: Optional[str] = None
    duration: Optional[float] = None
    stream_url: str


EditItemType = Literal["subtitle", "emoji", "shape"]
ShapeType = Literal["circle", "rect", "triangle", "arrow", "line", "star"]
SplitLayoutType = Literal["1", "2h", "2v", "3", "4", "pip"]


class EditItem(BaseModel):
    id: str
    type: EditItemType
    content: Optional[str] = None
    shapeType: Optional[ShapeType] = None
    x: float = Field(ge=0, le=1.5)
    y: float = Field(ge=0, le=1.5)
    width: Optional[float] = None
    height: Optional[float] = None
    scaleX: float = 1.0
    scaleY: float = 1.0
    angle: float = 0.0
    color: Optional[str] = "white"
    fontSize: Optional[int] = 36
    startTime: float = 0.0
    endTime: float = 999999.0
    overlayPng: Optional[str] = None


class SplitLayout(BaseModel):
    type: SplitLayoutType = "1"
    borderWidth: int = 2
    aspectRatio: str = "16:9"
    splitArea: float = Field(default=0.5, ge=0.1, le=0.9)


class TrackingPoint(BaseModel):
    frame: int
    cx: int
    cy: int
    w: int
    h: int


class ReframeConfig(BaseModel):
    enabled: bool = False
    aspect_ratio: str = "9:16"
    fps: float = 30.0
    video_width: int = 0
    video_height: int = 0
    points: List[TrackingPoint] = Field(default_factory=list)
    fix_center: bool = False
    smooth_boundary: bool = True
    predict_motion: bool = False


class BboxNorm(BaseModel):
    x: float
    y: float
    w: float
    h: float

    @model_validator(mode="after")
    def clamp_unit_box(self) -> "BboxNorm":
        w = min(max(float(self.w), 0.02), 1.0)
        h = min(max(float(self.h), 0.02), 1.0)
        x = min(max(float(self.x), 0.0), 1.0 - w)
        y = min(max(float(self.y), 0.0), 1.0 - h)
        return self.model_copy(update={"x": x, "y": y, "w": w, "h": h})


class TrackRequest(BaseModel):
    video_id: str
    time_sec: float = Field(ge=0)
    bbox: BboxNorm
    auto_track: bool = True
    predict_motion: bool = False
    smooth_boundary: bool = True

    @field_validator("time_sec", mode="before")
    @classmethod
    def coerce_time(cls, v: object) -> float:
        try:
            t = float(v)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return 0.0
        if t != t or t < 0:  # NaN
            return 0.0
        return t


class TrackResponse(BaseModel):
    fps: float
    width: int
    height: int
    start_frame: int
    points: List[TrackingPoint]


class ExportRequest(BaseModel):
    video_id: str
    edit_data: List[EditItem] = Field(default_factory=list)
    split_layout: SplitLayout = Field(default_factory=SplitLayout)
    use_bento4: bool = True
    reframe: Optional[ReframeConfig] = None


class ExportResponse(BaseModel):
    download_url: str
    filename: str


class GifClipSegment(BaseModel):
    start_time: float = Field(ge=0)
    duration: float = Field(default=2.5, gt=0, le=10)


GifExportFormat = Literal["gif", "webp"]


CropExportRatio = Literal["9:16", "1:1"]


class CropExportRequest(BaseModel):
    video_id: str
    crop: BboxNorm
    ratio: CropExportRatio = "9:16"
    edit_data: List[EditItem] = Field(default_factory=list)


class GifExportRequest(BaseModel):
    video_id: str
    segments: List[GifClipSegment] = Field(min_length=1, max_length=4)
    format: GifExportFormat = "gif"
    fps: int = Field(default=15, ge=8, le=30)
    width: int = Field(
        default=0,
        ge=0,
        le=8192,
        description="출력 가로 픽셀. 0이면 합성 해상도(원본×분할 수) 그대로",
    )