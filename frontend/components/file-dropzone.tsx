"use client";

import { DragEvent, useRef, useState } from "react";
import { motion } from "framer-motion";
import { UploadCloud } from "lucide-react";
import { useTransferStore } from "@/lib/store/transfer-store";

type DropState = "idle" | "active";

type FileDropzoneProps = {
  onFileSelected: (file: File | null) => void;
  onSendFile: () => void;
  onCancelSend: () => void;
  canSend: boolean;
  isSending: boolean;
  selectedFileName: string;
};

export function FileDropzone({
  onFileSelected,
  onSendFile,
  onCancelSend,
  canSend,
  isSending,
  selectedFileName,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dropState, setDropState] = useState<DropState>("idle");
  const { setTransferMeta, setTransferProgress } = useTransferStore();

  const applyFile = (file: File | null) => {
    if (!file) return;
    setTransferMeta({
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type,
    });
    setTransferProgress({
      progress: 0,
      transferredBytes: 0,
      speedMbps: 0,
      etaSeconds: 0,
    });
    onFileSelected(file);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDropState("idle");
    const file = event.dataTransfer.files?.[0] ?? null;
    applyFile(file);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDropState("active");
  };

  const onDragLeave = () => setDropState("idle");

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 }}
      className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-zinc-900">Select File</h2>
      <p className="mt-1 text-sm text-zinc-600">
        Drag and drop a file here, or choose manually.
      </p>

      <div
        role="button"
        tabIndex={0}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onClick={() => inputRef.current?.click()}
        className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
          dropState === "active"
            ? "border-zinc-900 bg-zinc-100"
            : "border-zinc-300 bg-zinc-50 hover:bg-zinc-100"
        }`}
      >
        <UploadCloud className="h-8 w-8 text-zinc-700" />
        <p className="mt-3 text-sm font-medium text-zinc-800">
          {selectedFileName ? "Selected file ready" : "Drop file to prepare transfer"}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          {selectedFileName || "Tap to browse or drag and drop"}
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(event) => applyFile(event.target.files?.[0] ?? null)}
      />

      <button
        type="button"
        onClick={onSendFile}
        disabled={!canSend || isSending}
        className="mt-4 w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSending ? "Sending..." : "Send Selected File"}
      </button>
      {isSending ? (
        <button
          type="button"
          onClick={onCancelSend}
          className="mt-2 w-full rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
        >
          Cancel Transfer
        </button>
      ) : null}
    </motion.section>
  );
}
