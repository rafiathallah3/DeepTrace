from fastapi import APIRouter

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/me")
async def get_current_session() -> dict:
    """Optional JWT session placeholder; defaults to anonymous guest mode."""
    return {
        "authenticated": False,
        "mode": "anonymous_guest",
        "nickname": "Guest",
    }
