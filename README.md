# PeerDrop - P2P File Transfer

PeerDrop is a browser-to-browser file transfer app built with Next.js + WebRTC (`simple-peer`) and a Socket.io signaling server.

## Stack

- Frontend: Next.js (App Router), React, Tailwind CSS, Framer Motion, Zustand
- Signaling: Node.js, Express, Socket.io
- P2P Data Plane: WebRTC DataChannel via `simple-peer`

## Features

- 6-digit room pairing code + shareable room link
- Direct peer-to-peer transfer (no file storage on server)
- Chunked transfer (`64KB` chunks)
- Backpressure protection using `dataChannel.bufferedAmount`
- Live progress metrics (progress %, speed MB/s, ETA)
- Receiver-side Blob assembly and automatic download
- Cancel in-progress transfer support

## Project Structure

```text
p2p/
├── backend/
│   ├── src/server.js
│   └── package.json
├── frontend/
│   ├── app/
│   ├── components/
│   ├── lib/store/
│   ├── lib/webrtc/
│   └── package.json
└── README.md
```

## Environment Variables

### Backend (`backend/.env`)

- `PORT=4000`
- `FRONTEND_ORIGIN=http://localhost:3000`

### Frontend (`frontend/.env.local`)

- `NEXT_PUBLIC_SIGNALING_URL=http://localhost:4000`

Use the included `.env.example` files as templates.

## Run Locally

### 1) Start signaling server

```bash
cd backend
npm install
npm run dev
```

### 2) Start frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in two tabs/devices. Create room on one side and join with the same code (or shared link) on the other.

## Production Notes

- Set `FRONTEND_ORIGIN` to your deployed frontend origin.
- Set `NEXT_PUBLIC_SIGNALING_URL` to your deployed signaling URL.
- Add TURN servers for restrictive NAT/firewall environments.
- Use HTTPS/WSS in production (required for secure WebRTC usage outside localhost).
