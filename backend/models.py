from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Fraction = Annotated[float, Field(ge=0, le=1, strict=True)]
Point = Annotated[list[Fraction], Field(min_length=2, max_length=2)]
Identifier = Annotated[str, Field(min_length=1, max_length=80)]
Label = Annotated[str, Field(min_length=1, max_length=100)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Measure(StrictModel):
    value: Annotated[float, Field(gt=0, le=10000, strict=True)]
    unit: Literal["m", "cm", "ft", "in"]
    source: Literal["extracted", "estimated"]


class Room(StrictModel):
    id: Identifier
    name: Label
    type: Label
    boundary: Annotated[list[Point], Field(min_length=3, max_length=80)]
    width: Measure | None
    depth: Measure | None


class Wall(StrictModel):
    id: Identifier
    a: Point
    b: Point
    kind: Literal["interior", "exterior"]
    thickness: Measure | None


class Opening(StrictModel):
    id: Identifier
    wallId: Identifier
    kind: Literal["door", "window"]
    start: Fraction
    end: Fraction
    height: Measure | None
    sill: Measure | None


class Plan(StrictModel):
    rooms: Annotated[list[Room], Field(min_length=1, max_length=60)]
    walls: Annotated[list[Wall], Field(min_length=1, max_length=240)]
    openings: Annotated[list[Opening], Field(max_length=160)]
    buildingWidth: Measure | None
    buildingDepth: Measure | None
    wallHeight: Measure | None
    warnings: Annotated[list[Annotated[str, Field(max_length=400)]], Field(max_length=30)]

    @model_validator(mode="after")
    def validate_structure(self):
        ids = [item.id for item in [*self.rooms, *self.walls, *self.openings]]
        if len(set(ids)) != len(ids):
            raise ValueError("Structural IDs must be unique")
        if all(wall.a == wall.b for wall in self.walls):
            raise ValueError("At least one wall must have nonzero length")
        wall_ids = {wall.id for wall in self.walls if wall.a != wall.b}
        if any(o.wallId not in wall_ids or o.start >= o.end for o in self.openings):
            self.warnings = [*self.warnings[:29], "Review openings with missing walls or invalid spans."]
        return self


class Extraction(StrictModel):
    supported: bool
    reason: Annotated[str, Field(max_length=400)]
    plan: Plan | None

    @model_validator(mode="after")
    def check_result(self):
        if self.supported != (self.plan is not None):
            raise ValueError("Supported pages must include a plan")
        return self
