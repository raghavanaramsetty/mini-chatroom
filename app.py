from datetime import datetime, timezone
import os
import uuid

from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit

app = Flask(
    __name__,
    template_folder="template",
    static_folder="style",
    static_url_path="/style",
)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "mini-chatroom-dev-secret")

socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")

MAX_USERS = 2
MAX_MESSAGES = 200
MAX_NAME_LENGTH = 30
MAX_MESSAGE_LENGTH = 2000
AVATAR_COLORS = ["#00a884", "#53bdeb"]

# Active connected users keyed by socket session ID
active_users = {}
# Last known info for up to two participants (preserves last seen after disconnect)
known_peers = {}
# In-memory message history for the room
messages = []


def utc_now_iso():
    """Return the current UTC timestamp as an ISO 8601 string."""
    return datetime.now(timezone.utc).isoformat()


def pick_avatar_color():
    """Assign a distinct avatar accent color to each of the two chat participants."""
    used = {u["color"] for u in active_users.values()}
    for color in AVATAR_COLORS:
        if color not in used:
            return color
    return AVATAR_COLORS[0]


def serialize_participants():
    """Build a list of currently online participants."""
    return [
        {
            "sid": sid,
            "name": user["name"],
            "color": user["color"],
            "online": True,
            "last_seen": None,
        }
        for sid, user in active_users.items()
    ]


def build_presence_payload():
    """Return online users along with the most recent disconnected peer if any."""
    online = serialize_participants()
    online_names = {u["name"].lower() for u in online}
    offline_peer = None

    if len(online) < MAX_USERS and known_peers:
        candidates = [
            peer
            for name_key, peer in known_peers.items()
            if name_key not in online_names
        ]
        if candidates:
            offline_peer = max(candidates, key=lambda p: p.get("last_seen") or "")

    return {
        "participants": online,
        "offline_peer": offline_peer,
        "max_users": MAX_USERS,
    }


def add_system_message(text):
    """Append and broadcast a subtle WhatsApp-style system event message."""
    msg = {
        "id": uuid.uuid4().hex,
        "type": "system",
        "text": text,
        "timestamp": utc_now_iso(),
    }
    messages.append(msg)
    if len(messages) > MAX_MESSAGES:
        del messages[:-MAX_MESSAGES]
    socketio.emit("new_message", msg)


@app.route("/")
def index():
    return render_template("index.html")


@socketio.on("join")
def handle_join(data):
    sid = request.sid
    raw_name = (data or {}).get("name", "")
    name = " ".join(str(raw_name).strip().split())

    if not name:
        emit("join_error", {"message": "Please enter your name to join."})
        return

    if len(name) > MAX_NAME_LENGTH:
        name = name[:MAX_NAME_LENGTH]

    # Re-joining same socket session
    if sid in active_users:
        emit(
            "joined",
            {
                "self": {
                    "sid": sid,
                    "name": active_users[sid]["name"],
                    "color": active_users[sid]["color"],
                },
                "messages": messages,
                "presence": build_presence_payload(),
            },
        )
        return

    if len(active_users) >= MAX_USERS:
        emit(
            "room_full",
            {
                "message": "This chat room already has 2 people. Please try again when someone leaves."
            },
        )
        return

    # Prevent exact duplicate display name when the other slot is taken
    if any(u["name"].lower() == name.lower() for u in active_users.values()):
        emit(
            "join_error",
            {"message": f'"{name}" is already in the room. Choose a different name.'},
        )
        return

    color = pick_avatar_color()
    active_users[sid] = {
        "name": name,
        "color": color,
        "joined_at": utc_now_iso(),
    }
    known_peers[name.lower()] = {
        "name": name,
        "color": color,
        "online": True,
        "last_seen": None,
    }

    # Upgrade any undelivered messages from the other user to "delivered"
    delivered_ids = []
    for msg in messages:
        if msg.get("type") == "chat" and msg.get("sender_name", "").lower() != name.lower():
            if msg.get("status") == "sent":
                msg["status"] = "delivered"
                delivered_ids.append(msg["id"])

    emit(
        "joined",
        {
            "self": {"sid": sid, "name": name, "color": color},
            "messages": messages,
            "presence": build_presence_payload(),
        },
    )

    if delivered_ids:
        socketio.emit(
            "message_status",
            {"ids": delivered_ids, "status": "delivered"},
        )

    socketio.emit("presence_update", build_presence_payload())
    add_system_message(f"{name} joined the chat")


@socketio.on("send_message")
def handle_send_message(data):
    sid = request.sid
    user = active_users.get(sid)
    if not user:
        emit("join_error", {"message": "Please join the chat first."})
        return

    text = str((data or {}).get("text", "")).strip()
    if not text:
        return

    if len(text) > MAX_MESSAGE_LENGTH:
        text = text[:MAX_MESSAGE_LENGTH]

    initial_status = "delivered" if len(active_users) >= MAX_USERS else "sent"
    msg = {
        "id": uuid.uuid4().hex,
        "type": "chat",
        "sender_sid": sid,
        "sender_name": user["name"],
        "sender_color": user["color"],
        "text": text,
        "timestamp": utc_now_iso(),
        "status": initial_status,
    }
    messages.append(msg)
    if len(messages) > MAX_MESSAGES:
        del messages[:-MAX_MESSAGES]

    socketio.emit("new_message", msg)


@socketio.on("typing")
def handle_typing(data):
    sid = request.sid
    user = active_users.get(sid)
    if not user:
        return

    is_typing = bool((data or {}).get("is_typing", False))
    emit(
        "user_typing",
        {"sid": sid, "name": user["name"], "is_typing": is_typing},
        broadcast=True,
        include_self=False,
    )


@socketio.on("mark_read")
def handle_mark_read():
    sid = request.sid
    user = active_users.get(sid)
    if not user:
        return

    read_ids = []
    for msg in messages:
        if msg.get("type") == "chat" and msg.get("sender_name", "").lower() != user["name"].lower():
            if msg.get("status") != "read":
                msg["status"] = "read"
                read_ids.append(msg["id"])

    if read_ids:
        socketio.emit("message_status", {"ids": read_ids, "status": "read"})


@socketio.on("clear_chat")
def handle_clear_chat():
    sid = request.sid
    user = active_users.get(sid)
    if not user:
        return

    messages.clear()
    socketio.emit("chat_cleared", {"by": user["name"]})


@socketio.on("leave_chat")
def handle_leave_chat():
    remove_user(request.sid)


@socketio.on("disconnect")
def handle_disconnect():
    remove_user(request.sid)


def remove_user(sid):
    user = active_users.pop(sid, None)
    if not user:
        return

    last_seen = utc_now_iso()
    known_peers[user["name"].lower()] = {
        "name": user["name"],
        "color": user["color"],
        "online": False,
        "last_seen": last_seen,
    }

    socketio.emit(
        "user_typing",
        {"sid": sid, "name": user["name"], "is_typing": False},
    )
    socketio.emit("presence_update", build_presence_payload())
    add_system_message(f"{user['name']} left the chat")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    socketio.run(
        app,
        host="0.0.0.0",
        port=port,
        debug=True,
        allow_unsafe_werkzeug=True,
    )
