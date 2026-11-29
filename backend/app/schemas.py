from pydantic import BaseModel, Field


class StarterModuleOut(BaseModel):
    id: str
    title: str
    topic: str
    difficulty: str
    source_code: str


class RoomCreateRequest(BaseModel):
    module_id: str | None = None
    guest_nickname: str = Field(default="Student", max_length=64)


class RoomOut(BaseModel):
    invite_code: str
    module_id: str | None = None
    active_step: int = 0
    connected_peers: int = 0


class MentorHintRequest(BaseModel):
    source_code: str
    current_line: int
    current_frame: dict = Field(default_factory=dict)
    next_frame: dict = Field(default_factory=dict)
    student_guess: str | None = None
    question: str | None = None
    error_message: str | None = None
    error_type: str | None = None


class MentorHintResponse(BaseModel):
    hint: str
    provider: str
