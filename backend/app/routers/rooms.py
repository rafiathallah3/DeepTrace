import json
import secrets
from collections import defaultdict

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from app.schemas import RoomCreateRequest, RoomOut

router = APIRouter(tags=["rooms"])

_rooms: dict[str, dict] = {}
_room_peers: dict[str, set[WebSocket]] = defaultdict(set)


async def _broadcast_presence(code: str) -> None:
    peers = _room_peers[code]
    payload = json.dumps({"type": "presence", "peers": len(peers)})
    stale: list[WebSocket] = []
    for peer in list(peers):
        try:
            await peer.send_text(payload)
        except Exception:
            stale.append(peer)
    for peer in stale:
        peers.discard(peer)


@router.post("/api/rooms", response_model=RoomOut)
async def create_room(payload: RoomCreateRequest) -> RoomOut:
    invite_code = secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].upper()
    _rooms[invite_code] = {
        "invite_code": invite_code,
        "module_id": payload.module_id,
        "active_step": 0,
    }
    return RoomOut(
        invite_code=invite_code,
        module_id=payload.module_id,
        active_step=0,
        connected_peers=0,
    )


@router.get("/api/rooms/{invite_code}", response_model=RoomOut)
async def get_room(invite_code: str) -> RoomOut:
    code = invite_code.upper()
    room = _rooms.get(code)
    if not room:
        raise HTTPException(status_code=404, detail="Study room not found")
    return RoomOut(
        invite_code=code,
        module_id=room["module_id"],
        active_step=room["active_step"],
        connected_peers=len(_room_peers[code]),
    )


@router.websocket("/ws/rooms/{invite_code}")
async def yjs_room_relay(websocket: WebSocket, invite_code: str) -> None:
    """Relays Yjs CRDT binary updates and lightweight JSON presence/step-sync events."""
    code = invite_code.upper()
    if code not in _rooms:
        _rooms[code] = {"invite_code": code, "module_id": None, "active_step": 0}

    await websocket.accept()
    peers = _room_peers[code]
    peers.add(websocket)
    await _broadcast_presence(code)

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break

            raw_bytes = message.get("bytes")
            raw_text = message.get("text")

            if raw_text is not None:
                try:
                    parsed = json.loads(raw_text)
                    if parsed.get("type") == "step" and isinstance(parsed.get("stepIdx"), int):
                        _rooms[code]["active_step"] = parsed["stepIdx"]
                except Exception:
                    pass

            stale: list[WebSocket] = []
            for peer in list(peers):
                if peer is websocket:
                    continue
                try:
                    if raw_bytes is not None:
                        await peer.send_bytes(raw_bytes)
                    elif raw_text is not None:
                        await peer.send_text(raw_text)
                except Exception:
                    stale.append(peer)

            for peer in stale:
                peers.discard(peer)
    except WebSocketDisconnect:
        pass
    finally:
        peers.discard(websocket)
        await _broadcast_presence(code)
