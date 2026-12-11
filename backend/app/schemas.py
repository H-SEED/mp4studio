from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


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


class ExportRequest(BaseModel):
    video_id: str
    edit_data: List[EditItem] = Field(default_factory=list)
    split_layout: SplitLayout = Field(default_factory=SplitLayout)
    use_bento4: bool = True


class ExportResponse(BaseModel):
    download_url: str
    filename: str