import asyncio
import json
import urllib.request

from fastapi import APIRouter

from app.config import settings
from app.schemas import MentorHintRequest, MentorHintResponse

router = APIRouter(prefix="/api/mentor", tags=["mentor"])

SOCRATIC_SYSTEM_PROMPT = (
    "You are DeepTrace's Socratic CS tutor for introductory programming using DAP pseudocode. "
    "Never reveal the final answer or write the corrected code directly. "
    "Instead, ask one concise, guiding question (1-2 sentences) that helps the student diagnose "
    "the undeclared variable, infinite loop condition, or state transition themselves."
)


def _stub_hint(payload: MentorHintRequest) -> MentorHintResponse:
    if payload.error_type == "undeclared_variable":
        return MentorHintResponse(
            hint=(
                f"Line {payload.current_line} references a variable that isn't in Memory yet. "
                "Before using a variable inside `algorithm`, which block at the top of a DAP program "
                "must declare its name and data type?"
            ),
            provider="stub",
        )
    if payload.error_type == "infinite_loop":
        return MentorHintResponse(
            hint=(
                f"Your loop near line {payload.current_line} hit the 1,000-step safety limit. "
                "Look at the loop condition — what variable is being tested, and does the loop body "
                "actually move it closer to making that condition false?"
            ),
            provider="stub",
        )
    return MentorHintResponse(
        hint=(
            f"Look closely at line {payload.current_line}: which variable is on the left side "
            "of `<-`, and how does its current value in Memory change before the next step?"
        ),
        provider="stub",
    )


@router.post("/hint", response_model=MentorHintResponse)
async def get_socratic_hint(payload: MentorHintRequest) -> MentorHintResponse:
    prompt = (
        f"DAP Source:\n{payload.source_code}\n\n"
        f"Current line: {payload.current_line}\n"
        f"Error type: {payload.error_type or 'None'}\n"
        f"Error message: {payload.error_message or 'None'}\n"
        f"Current frame: {payload.current_frame}\n"
        f"Next frame: {payload.next_frame}\n"
        f"Student guess: {payload.student_guess or 'None'}\n"
        f"Student question: {payload.question or 'Auto-triggered or requested hint'}"
    )

    if settings.gemini_api_key:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(system_instruction=SOCRATIC_SYSTEM_PROMPT),
        )
        return MentorHintResponse(
            hint=(response.text or "What changes on this line before moving to the next statement?").strip(),
            provider="gemini",
        )

    try:
        def _call_ollama() -> str:
            req_body = json.dumps(
                {
                    "model": settings.ollama_model,
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": SOCRATIC_SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                f"{settings.ollama_base_url.rstrip('/')}/api/chat",
                data=req_body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return (data.get("message", {}).get("content") or "").strip()

        hint = await asyncio.to_thread(_call_ollama)
        if hint:
            return MentorHintResponse(
                hint=hint,
                provider=f"ollama:{settings.ollama_model}",
            )
    except Exception:
        pass

    return _stub_hint(payload)
