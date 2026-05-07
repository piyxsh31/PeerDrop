"use client";

import { motion } from "framer-motion";
import { useTransferStore } from "@/lib/store/transfer-store";

type TransferStatusProps = {
  onCancelTransfer: () => void;
  canCancelTransfer: boolean;
};

const formatBytes = (bytes: number) => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(2)} ${units[unitIndex]}`;
};

export function TransferStatus({
  onCancelTransfer,
  canCancelTransfer,
}: TransferStatusProps) {
  const {
    connectionStatus,
    transferMeta,
    progress,
    transferredBytes,
    speedMbps,
    etaSeconds,
    lastMessage,
    receivedFileName,
    receivedFileUrl,
  } = useTransferStore();

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05 }}
      className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-zinc-900">Transfer Status</h2>
      <p className="mt-1 text-sm text-zinc-600">
        Connection: <span className="font-medium capitalize">{connectionStatus}</span>
      </p>

      <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-zinc-200">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          className="h-full rounded-full bg-zinc-900"
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg bg-zinc-50 p-3">
          <p className="text-zinc-500">Progress</p>
          <p className="font-medium text-zinc-900">{progress.toFixed(1)}%</p>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <p className="text-zinc-500">Transferred</p>
          <p className="font-medium text-zinc-900">{formatBytes(transferredBytes)}</p>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <p className="text-zinc-500">Speed</p>
          <p className="font-medium text-zinc-900">{speedMbps.toFixed(2)} MB/s</p>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3">
          <p className="text-zinc-500">ETA</p>
          <p className="font-medium text-zinc-900">{etaSeconds.toFixed(0)}s</p>
        </div>
      </div>

      {transferMeta ? (
        <div className="mt-4 rounded-lg border border-zinc-200 p-3 text-sm">
          <p className="truncate font-medium text-zinc-900">{transferMeta.fileName}</p>
          <p className="text-zinc-500">
            {formatBytes(transferMeta.fileSize)} - {transferMeta.fileType || "Unknown type"}
          </p>
        </div>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">No file selected yet.</p>
      )}

      <p className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700">
        {lastMessage || "No peer messages yet."}
      </p>

      {receivedFileUrl ? (
        <a
          href={receivedFileUrl}
          download={receivedFileName}
          className="mt-3 block rounded-lg bg-zinc-900 px-4 py-2 text-center text-sm font-medium text-white transition hover:bg-zinc-700"
        >
          Download Received File
        </a>
      ) : null}

      {canCancelTransfer ? (
        <button
          type="button"
          onClick={onCancelTransfer}
          className="mt-3 w-full rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
        >
          Cancel Transfer
        </button>
      ) : null}
    </motion.section>
  );
}
