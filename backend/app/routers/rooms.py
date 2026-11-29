import json
import secrets
from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from app.schemas import RoomCreateRequest, RoomOut

router = APIRouter(tags=["rooms"])

_MEMBER_COLORS = [
    "#4f46e5",  # indigo
    "#059669",  # emerald
    "#d97706",  # amber
    "#e11d48",  # rose
    "#0284c7",  # sky
    "#7c3aed",  # violet
    "#0d9488",  # teal
    "#ea580c",  # orange
]

_rooms: dict[str, dict] = {}
_room_peers: dict[str, set[WebSocket]] = defaultdict(set)
_room_peer_meta: dict[str, dict[WebSocket, dict]] = defaultdict(dict)
_room_yjs_updates: dict[str, list[bytes]] = defaultdict(list)
_room_chat: dict[str, list[dict]] = defaultdict(list)

MAX_CHAT_HISTORY = 100


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _resolve_display_name(raw_name: str | None, is_anonymous: bool) -> tuple[str, bool]:
    cleaned = (raw_name or "").strip()[:32]
    if is_anonymous or not cleaned:
        suffix = secrets.randbelow(9000) + 1000
        return f"Anon #{suffix}", True
    return cleaned, False


def _room_to_out(code: str, room: dict) -> RoomOut:
    return RoomOut(
        invite_code=code,
        title=room.get("title", "Algorithm Study Session"),
        topic=room.get("topic", ""),
        host_name=room.get("host_name", "Anonymous"),
        module_id=room.get("module_id"),
        active_step=int(room.get("active_step", 0)),
        connected_peers=len(_room_peers[code]),
        created_at=room.get("created_at", ""),
    )


def _members_list(code: str) -> list[dict]:
    return list(_room_peer_meta[code].values())


async def _broadcast_json(code: str, payload: dict, exclude: WebSocket | None = None) -> None:
    peers = _room_peers[code]
    text = json.dumps(payload)
    stale: list[WebSocket] = []
    for peer in list(peers):
        if peer is exclude:
            continue
        try:
            await peer.send_text(text)
        except Exception:
            stale.append(peer)
    for peer in stale:
        peers.discard(peer)
        _room_peer_meta[code].pop(peer, None)


async def _broadcast_presence(code: str) -> None:
    members = _members_list(code)
    await _broadcast_json(
        code,
        {
            "type": "presence",
            "peers": len(members),
            "members": members,
        },
    )


def _append_chat(code: str, msg: dict) -> dict:
    history = _room_chat[code]
    history.append(msg)
    if len(history) > MAX_CHAT_HISTORY:
        del history[:-MAX_CHAT_HISTORY]
    return msg


@router.get("/api/rooms", response_model=list[RoomOut])
async def list_rooms() -> list[RoomOut]:
    items = [_room_to_out(code, room) for code, room in _rooms.items()]
    items.sort(key=lambda r: (r.connected_peers, r.created_at), reverse=True)
    return items


@router.post("/api/rooms", response_model=RoomOut)
async def create_room(payload: RoomCreateRequest) -> RoomOut:
    invite_code = secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].upper()
    title = payload.title.strip()[:100] or "Algorithm Study Session"
    topic = payload.topic.strip()[:180]
    host_name, _ = _resolve_display_name(payload.guest_nickname, payload.is_anonymous)

    _rooms[invite_code] = {
        "invite_code": invite_code,
        "title": title,
        "topic": topic,
        "host_name": host_name,
        "module_id": payload.module_id,
        "active_step": 0,
        "has_run": False,
        "created_at": _utcnow_iso(),
    }
    _room_yjs_updates[invite_code] = []
    _room_chat[invite_code] = []
    return _room_to_out(invite_code, _rooms[invite_code])


@router.get("/api/rooms/{invite_code}", response_model=RoomOut)
async def get_room(invite_code: str) -> RoomOut:
    code = invite_code.upper()
    room = _rooms.get(code)
    if not room:
        raise HTTPException(status_code=404, detail="Study room not found")
    return _room_to_out(code, room)


@router.websocket("/ws/rooms/{invite_code}")
async def yjs_room_relay(
    websocket: WebSocket,
    invite_code: str,
    name: str = Query(default=""),
    anonymous: bool = Query(default=False),
) -> None:
    """Relays Yjs CRDT binary updates, run/step sync, member roster, and live chat."""
    code = invite_code.upper()
    if code not in _rooms:
        _rooms[code] = {
            "invite_code": code,
            "title": f"Study Room {code}",
            "topic": "",
            "host_name": "Anonymous",
            "module_id": None,
            "active_step": 0,
            "has_run": False,
            "created_at": _utcnow_iso(),
        }

    await websocket.accept()
    peers = _room_peers[code]
    peers.add(websocket)

    display_name, is_anon = _resolve_display_name(name, anonymous)
    member_id = secrets.token_hex(4)
    color = _MEMBER_COLORS[len(_room_peer_meta[code]) % len(_MEMBER_COLORS)]
    member_info = {
        "id": member_id,
        "name": display_name,
        "isAnonymous": is_anon,
        "color": color,
    }
    _room_peer_meta[code][websocket] = member_info

    # 1. Replay buffered Yjs updates so joiners receive the exact live document
    updates = _room_yjs_updates[code]
    for upd in list(updates):
        try:
            await websocket.send_bytes(upd)
        except Exception:
            break

    # 2. Send sync_init with room metadata, self identity, online roster, and chat history
    room = _rooms[code]
    try:
        await websocket.send_text(
            json.dumps(
                {
                    "type": "sync_init",
                    "hasDoc": len(updates) > 0,
                    "hasRun": bool(room.get("has_run", False)),
                    "stepIdx": int(room.get("active_step", 0)),
                    "peers": len(peers),
                    "title": room.get("title", f"Study Room {code}"),
                    "topic": room.get("topic", ""),
                    "hostName": room.get("host_name", "Anonymous"),
                    "self": member_info,
                    "members": _members_list(code),
                    "messages": list(_room_chat[code]),
                }
            )
        )
    except Exception:
        pass

    # 3. Announce join in chat & update presence for everyone
    join_msg = _append_chat(
        code,
        {
            "id": secrets.token_hex(6),
            "kind": "system",
            "text": f"{display_name} joined the study room",
            "timestamp": _utcnow_iso(),
        },
    )
    await _broadcast_json(code, {"type": "chat", "message": join_msg})
    await _broadcast_presence(code)

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break

            raw_bytes = message.get("bytes")
            raw_text = message.get("text")

            if raw_bytes is not None:
                _room_yjs_updates[code].append(raw_bytes)
                stale: list[WebSocket] = []
                for peer in list(peers):
                    if peer is websocket:
                        continue
                    try:
                        await peer.send_bytes(raw_bytes)
                    except Exception:
                        stale.append(peer)
                for peer in stale:
                    peers.discard(peer)
                    _room_peer_meta[code].pop(peer, None)
                continue

            if raw_text is not None:
                try:
                    parsed = json.loads(raw_text)
                except Exception:
                    continue

                msg_type = parsed.get("type")

                if msg_type == "chat":
                    text = str(parsed.get("text") or "").strip()[:500]
                    if not text:
                        continue
                    step_ref = parsed.get("stepRef")
                    clean_ref = None
                    if isinstance(step_ref, dict) and isinstance(step_ref.get("stepIdx"), int):
                        clean_ref = {
                            "stepIdx": step_ref["stepIdx"],
                            "line": int(step_ref.get("line", 0)) if isinstance(step_ref.get("line"), int) else 0,
                        }
                    chat_msg = _append_chat(
                        code,
                        {
                            "id": secrets.token_hex(6),
                            "kind": "user",
                            "senderId": member_id,
                            "senderName": display_name,
                            "isAnonymous": is_anon,
                            "color": color,
                            "text": text,
                            "stepRef": clean_ref,
                            "timestamp": _utcnow_iso(),
                        },
                    )
                    # Broadcast to ALL peers including sender for canonical ordering
                    await _broadcast_json(code, {"type": "chat", "message": chat_msg})
                    continue

                if msg_type == "step" and isinstance(parsed.get("stepIdx"), int):
                    room["active_step"] = parsed["stepIdx"]
                elif msg_type == "run":
                    room["has_run"] = True
                    if isinstance(parsed.get("stepIdx"), int):
                        room["active_step"] = parsed["stepIdx"]

                await _broadcast_json(code, parsed, exclude=websocket)
    except WebSocketDisconnect:
        pass
    finally:
        peers.discard(websocket)
        _room_peer_meta[code].pop(websocket, None)
        if peers:
            leave_msg = _append_chat(
                code,
                {
                    "id": secrets.token_hex(6),
                    "kind": "system",
                    "text": f"{display_name} left the room",
                    "timestamp": _utcnow_iso(),
                },
            )
            await _broadcast_json(code, {"type": "chat", "message": leave_msg})
        await _broadcast_presence(code)
