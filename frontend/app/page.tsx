"use client";

import { useState } from "react";
import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { FileDropzone } from "@/components/file-dropzone";
import { RoomPanel } from "@/components/room-panel";
import { TransferStatus } from "@/components/transfer-status";
import { useTransferStore } from "@/lib/store/transfer-store";
import { usePeerConnection } from "@/lib/webrtc/use-peer-connection";

export default function Home() {
  const autoJoinedRoomRef = useRef<string | null>(null);
  const [textMessage, setTextMessage] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const {
    createRoom,
    joinRoom,
    leaveRoom,
    sendMessage,
    sendFile,
    cancelSend,
    isSending,
    isPeerConnected,
  } = usePeerConnection();
  const roomCode = useTransferStore((state) => state.roomCode);

  const submitMessage = () => {
    if (!textMessage.trim()) return;
    sendMessage(textMessage);
    setTextMessage("");
  };

  const submitFile = () => {
    if (!selectedFile) return;
    const fileToSend = selectedFile;
    setSelectedFile(null);
    void sendFile(fileToSend);
  };

  const submitJoin = () => {
    if (!/^\d{6}$/.test(joinCode)) return;
    joinRoom(joinCode);
  };

  useEffect(() => {
    const roomFromQuery = new URLSearchParams(window.location.search).get("room");
    if (!roomFromQuery || !/^\d{6}$/.test(roomFromQuery)) return;
    if (autoJoinedRoomRef.current === roomFromQuery) return;
    autoJoinedRoomRef.current = roomFromQuery;
    joinRoom(roomFromQuery);
  }, [joinRoom]);

  return (
    <div className="min-h-screen bg-zinc-100 px-4 py-10 font-sans text-zinc-900">
      <main className="mx-auto w-full max-w-5xl">
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8"
        >
          <h1 className="text-3xl font-bold tracking-tight">PeerDrop</h1>
          <p className="mt-2 text-sm text-zinc-600">
            Direct browser-to-browser file transfer with room code pairing.
          </p>
        </motion.header>

        {!roomCode ? (
          <section className="mx-auto mt-16 w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold text-zinc-900">Create or Join Room</h2>
            <p className="mt-2 text-sm text-zinc-600">
              Start by generating a code or entering one from another device.
            </p>

            <button
              type="button"
              onClick={createRoom}
              className="mt-5 w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700"
            >
              Create Room
            </button>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.replace(/\D/g, ""))}
                placeholder="Enter 6-digit code"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none ring-blue-500 focus:ring-2"
              />
              <button
                type="button"
                onClick={submitJoin}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
              >
                Join
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="grid gap-4 md:grid-cols-2">
              <RoomPanel onCreateRoom={createRoom} onJoinAnotherRoom={leaveRoom} />
              <TransferStatus onCancelTransfer={cancelSend} canCancelTransfer={isSending} />
            </section>

            <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-zinc-900">Data Channel Test</h2>
              <p className="mt-1 text-sm text-zinc-600">
                Send a text ping after both peers are connected.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={textMessage}
                  onChange={(event) => setTextMessage(event.target.value)}
                  placeholder="Type a message"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none ring-blue-500 focus:ring-2"
                />
                <button
                  type="button"
                  onClick={submitMessage}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700"
                >
                  Send
                </button>
              </div>
            </section>

            <section className="mt-4">
              <FileDropzone
                onFileSelected={setSelectedFile}
                onSendFile={submitFile}
                onCancelSend={cancelSend}
                canSend={Boolean(selectedFile) && isPeerConnected}
                isSending={isSending}
                selectedFileName={selectedFile?.name ?? ""}
              />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
