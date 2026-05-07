"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link2, RefreshCcw } from "lucide-react";
import { useTransferStore } from "@/lib/store/transfer-store";

type RoomPanelProps = {
  onCreateRoom: () => void;
  onJoinAnotherRoom: () => void;
};

export function RoomPanel({
  onCreateRoom,
  onJoinAnotherRoom,
}: RoomPanelProps) {
  const [copied, setCopied] = useState(false);
  const { roomCode, shareLink, connectionStatus, signalingConnected } =
    useTransferStore();

  const canCopy = useMemo(() => Boolean(roomCode && shareLink), [roomCode, shareLink]);

  const fallbackCopy = (text: string) => {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const success = document.execCommand("copy");
    document.body.removeChild(textarea);
    return success;
  };

  const copyLink = async () => {
    if (!canCopy) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareLink);
      } else {
        fallbackCopy(shareLink);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      fallbackCopy(shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900">Room Pairing</h2>
        <button
          type="button"
          onClick={onCreateRoom}
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 transition hover:bg-zinc-100"
        >
          <RefreshCcw className="h-4 w-4" />
          New Code
        </button>
      </div>

      <div className="mt-4 rounded-xl bg-zinc-50 p-4 text-center">
        <p className="text-xs uppercase tracking-wide text-zinc-500">Current room code</p>
        <p className="mt-1 text-3xl font-bold tracking-[0.2em] text-zinc-900">
          {roomCode || "------"}
        </p>
      </div>

      <button
        type="button"
        onClick={onJoinAnotherRoom}
        className="mt-4 w-full rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
      >
        Join Another Room
      </button>

      <button
        type="button"
        onClick={copyLink}
        disabled={!canCopy}
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Link2 className="h-4 w-4" />
        {copied ? "Link Copied" : "Copy Share Link"}
      </button>

      <AnimatePresence mode="wait">
        <motion.p
          key={connectionStatus}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          className="mt-3 text-sm text-zinc-600"
        >
          Status: <span className="font-medium capitalize">{connectionStatus}</span>
        </motion.p>
      </AnimatePresence>
      <p className="mt-1 text-xs text-zinc-500">
        Signaling: {signalingConnected ? "Connected" : "Disconnected"}
      </p>
    </motion.section>
  );
}
