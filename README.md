# Mini Chatroom

A lightweight, real-time two-person chat web app with a classic **WhatsApp dark theme**, built using **Flask** and **Flask-SocketIO**.

Two users can open the app in separate browser tabs (or on two devices on the same network) and chat live with instant delivery ticks, read receipts, typing indicators, and online status.

---

## Features

- **Real-time 1-on-1 chat** powered by WebSockets (`Flask-SocketIO`)
- **2-person room limit** with friendly `"room full"` protection and duplicate-name checks
- **Classic WhatsApp dark UI** with subtle SVG doodle wallpaper, grouped message bubbles with corner tails, and responsive desktop/mobile layout
- **Message status ticks**:
  - Single grey tick — sent (partner offline)
  - Double grey ticks — delivered (partner online)
  - Double blue ticks — read (partner has the chat open and scrolled to the latest message)
- **Live presence & typing indicator** — `online`, `typing…`, and `last seen` timestamps
- **Message timestamps & date dividers** (`Today`, `Yesterday`, formatted date)
- **Built-in emoji picker** (no external emoji library needed)
- **Scroll-to-bottom button** with unread message counter badge
- **In-app clear chat confirmation modal** and **Leave chat** button
- **Tab unread count** and subtle optional receive tone

---

## Project Structure

```text
mini-chatroom/
├── app.py                # Flask & Flask-SocketIO backend server
├── requirements.txt      # Python dependencies
├── .gitignore            # Git ignore rules for Python/Flask projects
├── template/
│   └── index.html        # WhatsApp-style dark chatroom markup
└── style/
    ├── style.css         # WhatsApp dark theme styles & responsive layout
    └── script.js         # Real-time Socket.IO client logic
```

> **Note:** `app.py` configures Flask explicitly with `template_folder="template"` and `static_folder="style"` (`static_url_path="/style"`) to match this folder structure.

---

## Tech Stack

- **Backend:** Python, Flask, Flask-SocketIO (`threading` async mode), `simple-websocket`
- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Socket.IO client (`4.7.5` CDN)

---

## Getting Started (Run Locally)

### 1. Clone the repository

```bash
git clone https://github.com/raghavanaramsetty/mini-chatroom.git
cd mini-chatroom
```

### 2. Install dependencies

*(Optional: create and activate a virtual environment first.)*

```bash
pip install -r requirements.txt
```

What `requirements.txt` installs:
- **Flask** — serves the web page and static CSS/JS files
- **Flask-SocketIO** — handles instant two-way real-time messaging
- **simple-websocket** — provides WebSocket support on modern Python versions

### 3. Run the app

```bash
python3 app.py
```

By default, the server starts on port `5000` (configurable via the `PORT` environment variable).

### 4. Test two-person chatting

1. Open `http://127.0.0.1:5000` in **two browser tabs** (or on two devices connected to the same Wi-Fi/network using your computer's local IP).
2. Enter two different display names and start chatting.

---

## How Messages Are Stored

Messages are stored **in memory only** for the active server session (`messages` list in `app.py`, capped at the most recent 200 messages). Restarting the server or clicking the trash icon clears the conversation history.

---

## Environment Variables (Optional)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5000` | Port for the Flask-SocketIO server |
| `SECRET_KEY` | `mini-chatroom-dev-secret` | Flask session secret key |
