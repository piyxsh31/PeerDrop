"use client";

import { create } from "zustand";

export type ConnectionStatus =
  | "idle"
  | "waiting"
  | "connected"
  | "transferring"
  | "complete";

export type TransferMeta = {
  fileName: string;
  fileSize: number;
  fileType: string;
};

type TransferStore = {
  roomCode: string;
  shareLink: string;
  connectionStatus: ConnectionStatus;
  transferMeta: TransferMeta | null;
  progress: number;
  transferredBytes: number;
  speedMbps: number;
  etaSeconds: number;
  lastMessage: string;
  signalingConnected: boolean;
  receivedFileName: string;
  receivedFileUrl: string;
  setRoomCode: (roomCode: string) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setSignalingConnected: (connected: boolean) => void;
  setLastMessage: (message: string) => void;
  setReceivedFile: (payload: { name: string; url: string }) => void;
  clearReceivedFile: () => void;
  setTransferMeta: (meta: TransferMeta | null) => void;
  setTransferProgress: (payload: {
    progress: number;
    transferredBytes: number;
    speedMbps: number;
    etaSeconds: number;
  }) => void;
  resetTransfer: () => void;
};

const createShareLink = (roomCode: string) => {
  if (typeof window === "undefined" || !roomCode) return "";
  return `${window.location.origin}/?room=${roomCode}`;
};

export const useTransferStore = create<TransferStore>((set) => ({
  roomCode: "",
  shareLink: "",
  connectionStatus: "idle",
  transferMeta: null,
  progress: 0,
  transferredBytes: 0,
  speedMbps: 0,
  etaSeconds: 0,
  lastMessage: "",
  signalingConnected: false,
  receivedFileName: "",
  receivedFileUrl: "",
  setRoomCode: (roomCode) =>
    set({
      roomCode,
      shareLink: createShareLink(roomCode),
    }),
  setConnectionStatus: (status) => set({ connectionStatus: status }),
  setSignalingConnected: (connected) => set({ signalingConnected: connected }),
  setLastMessage: (message) => set({ lastMessage: message }),
  setReceivedFile: ({ name, url }) =>
    set({
      receivedFileName: name,
      receivedFileUrl: url,
    }),
  clearReceivedFile: () =>
    set({
      receivedFileName: "",
      receivedFileUrl: "",
    }),
  setTransferMeta: (meta) => set({ transferMeta: meta }),
  setTransferProgress: (payload) =>
    set({
      progress: payload.progress,
      transferredBytes: payload.transferredBytes,
      speedMbps: payload.speedMbps,
      etaSeconds: payload.etaSeconds,
    }),
  resetTransfer: () =>
    set({
      transferMeta: null,
      progress: 0,
      transferredBytes: 0,
      speedMbps: 0,
      etaSeconds: 0,
      lastMessage: "",
      receivedFileName: "",
      receivedFileUrl: "",
      connectionStatus: "idle",
    }),
}));
