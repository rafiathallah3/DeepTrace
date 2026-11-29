from fastapi import APIRouter

from app.config import settings
from app.schemas import MentorHintRequest, MentorHintResponse

router = APIRouter(prefix="/api/mentor", tags=["mentor"])

SOCRATIC_SYSTEM_PROMPT = (
    "You are DeepTrace's Socratic CS tutor for introductory programming using DAP pseudocode. "
    "Never reveal the final answer or exact next variable value directly. "
    "Instead, ask one concise, guiding question (1-2 sentences) that helps the student trace "
    "the current line and discover the state transition themselves."
)


@router.post("/hint", response_model=MentorHintResponse)
async def get_socratic_hint(payload: MentorHintRequest) -> MentorHintResponse:
    if not settings.gemini_api_key:
        return MentorHintResponse(
            hint=(
                f"Look closely at line {payload.current_line}: which variable is on the left side "
                "of the `<-` assignment, and how does its current value change before the next step?"
            ),
            provider="stub",
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=settings.gemini_api_key)
    prompt = (
        f"DAP Source:\n{payload.source_code}\n\n"
        f"Current line: {payload.current_line}\n"
        f"Current frame: {payload.current_frame}\n"
        f"Next frame: {payload.next_frame}\n"
        f"Student guess: {payload.student_guess or 'None'}\n"
        f"Student question: {payload.question or 'Requested a hint'}"
    )
    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
        config=types.GenerateContentConfig(system_instruction=SOCRATIC_SYSTEM_PROMPT),
    )
    return MentorHintResponse(
        hint=(response.text or "What changes on this line before moving to the next statement?").strip(),
        provider="gemini",
    )
