"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Peer, { Instance as PeerInstance, SignalData } from "simple-peer";
import { io, Socket } from "socket.io-client";
import { useTransferStore } from "@/lib/store/transfer-store";

const getSignalingUrl = () => {
  if (process.env.NEXT_PUBLIC_SIGNALING_URL) {
    return process.env.NEXT_PUBLIC_SIGNALING_URL;
  }
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:4000`;
  }
  return "http://localhost:4000";
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

const CHUNK_SIZE = 64 * 1024;
const HIGH_WATER_MARK = 1 * 1024 * 1024;
const LOW_WATER_MARK = 256 * 1024;

const PACKET_TEXT = 1;
const PACKET_FILE_META = 2;
const PACKET_FILE_CHUNK = 3;
const PACKET_FILE_END = 4;
const PACKET_FILE_CANCEL = 5;

type BinaryPacket =
  | { type: "TEXT"; payload: string }
  | {
      type: "FILE_META";
      payload: {
        transferId: number;
        name: string;
        size: number;
        mimeType: string;
      };
    }
  | {
      type: "FILE_CHUNK";
      payload: {
        transferId: number;
        chunk: Uint8Array;
      };
    }
  | { type: "FILE_END"; payload: { transferId: number } }
  | { type: "FILE_CANCEL"; payload: { transferId: number; reason?: string } };

const getSignalEventName = (signal: SignalData) => {
  if (typeof signal === "object" && signal && "type" in signal) {
    if (signal.type === "offer") return "offer";
    if (signal.type === "answer") return "answer";
  }
  return "ice-candidate";
};

const getDataChannel = (peer: PeerInstance): RTCDataChannel | null => {
  const maybeChannel = (peer as unknown as { _channel?: RTCDataChannel })._channel;
  return maybeChannel ?? null;
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const createTransferId = () => Math.floor(Math.random() * 0xffffffff);

const readSliceAsArrayBuffer = (slice: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read chunk as ArrayBuffer"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.readAsArrayBuffer(slice);
  });

const buildTextPacket = (text: string) => {
  const payload = textEncoder.encode(text);
  const buffer = new ArrayBuffer(1 + 4 + payload.length);
  const view = new DataView(buffer);
  let offset = 0;
  view.setUint8(offset, PACKET_TEXT);
  offset += 1;
  view.setUint32(offset, payload.length);
  offset += 4;
  new Uint8Array(buffer, offset).set(payload);
  return buffer;
};

const buildFileMetaPacket = (payload: {
  transferId: number;
  name: string;
  size: number;
  mimeType: string;
}) => {
  const nameBytes = textEncoder.encode(payload.name);
  const mimeBytes = textEncoder.encode(payload.mimeType);
  const buffer = new ArrayBuffer(1 + 4 + 8 + 2 + 2 + nameBytes.length + mimeBytes.length);
  const view = new DataView(buffer);
  let offset = 0;
  view.setUint8(offset, PACKET_FILE_META);
  offset += 1;
  view.setUint32(offset, payload.transferId);
  offset += 4;
  view.setFloat64(offset, payload.size);
  offset += 8;
  view.setUint16(offset, nameBytes.length);
  offset += 2;
  view.setUint16(offset, mimeBytes.length);
  offset += 2;
  new Uint8Array(buffer, offset, nameBytes.length).set(nameBytes);
  offset += nameBytes.length;
  new Uint8Array(buffer, offset, mimeBytes.length).set(mimeBytes);
  return buffer;
};

const buildFileChunkPacket = (transferId: number, chunkBuffer: ArrayBuffer) => {
  const chunk = new Uint8Array(chunkBuffer);
  const buffer = new ArrayBuffer(1 + 4 + 4 + chunk.length);
  const view = new DataView(buffer);
  let offset = 0;
  view.setUint8(offset, PACKET_FILE_CHUNK);
  offset += 1;
  view.setUint32(offset, transferId);
  offset += 4;
  view.setUint32(offset, chunk.length);
  offset += 4;
  new Uint8Array(buffer, offset, chunk.length).set(chunk);
  return buffer;
};

const buildFileEndPacket = (transferId: number) => {
  const buffer = new ArrayBuffer(1 + 4);
  const view = new DataView(buffer);
  view.setUint8(0, PACKET_FILE_END);
  view.setUint32(1, transferId);
  return buffer;
};

const buildFileCancelPacket = (transferId: number, reason?: string) => {
  const reasonBytes = textEncoder.encode(reason ?? "");
  const buffer = new ArrayBuffer(1 + 4 + 2 + reasonBytes.length);
  const view = new DataView(buffer);
  let offset = 0;
  view.setUint8(offset, PACKET_FILE_CANCEL);
  offset += 1;
  view.setUint32(offset, transferId);
  offset += 4;
  view.setUint16(offset, reasonBytes.length);
  offset += 2;
  new Uint8Array(buffer, offset).set(reasonBytes);
  return buffer;
};

const parsePacket = (raw: ArrayBuffer | Uint8Array): BinaryPacket | null => {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (bytes.length < 1) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = view.getUint8(0);

  if (type === PACKET_TEXT) {
    if (bytes.length < 5) return null;
    const textLen = view.getUint32(1);
    if (bytes.length < 5 + textLen) return null;
    const text = textDecoder.decode(bytes.subarray(5, 5 + textLen));
    return { type: "TEXT", payload: text };
  }

  if (type === PACKET_FILE_META) {
    if (bytes.length < 17) return null;
    const transferId = view.getUint32(1);
    const size = view.getFloat64(5);
    const nameLen = view.getUint16(13);
    const mimeLen = view.getUint16(15);
    const start = 17;
    const end = start + nameLen + mimeLen;
    if (bytes.length < end) return null;
    const name = textDecoder.decode(bytes.subarray(start, start + nameLen));
    const mimeType = textDecoder.decode(
      bytes.subarray(start + nameLen, start + nameLen + mimeLen),
    );
    return { type: "FILE_META", payload: { transferId, name, size, mimeType } };
  }

  if (type === PACKET_FILE_CHUNK) {
    if (bytes.length < 9) return null;
    const transferId = view.getUint32(1);
    const chunkLen = view.getUint32(5);
    if (bytes.length < 9 + chunkLen) return null;
    const chunk = bytes.subarray(9, 9 + chunkLen);
    return { type: "FILE_CHUNK", payload: { transferId, chunk } };
  }

  if (type === PACKET_FILE_END) {
    if (bytes.length < 5) return null;
    return { type: "FILE_END", payload: { transferId: view.getUint32(1) } };
  }

  if (type === PACKET_FILE_CANCEL) {
    if (bytes.length < 7) return null;
    const transferId = view.getUint32(1);
    const reasonLen = view.getUint16(5);
    if (bytes.length < 7 + reasonLen) return null;
    const reason = textDecoder.decode(bytes.subarray(7, 7 + reasonLen));
    return { type: "FILE_CANCEL", payload: { transferId, reason } };
  }

  return null;
};

export function usePeerConnection() {
  const [isSending, setIsSending] = useState(false);
  const [isPeerConnected, setIsPeerConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<PeerInstance | null>(null);
  const roomCodeRef = useRef<string>("");
  const incomingChunksRef = useRef<ArrayBuffer[]>([]);
  const incomingMetaRef = useRef<{
    transferId: number;
    name: string;
    size: number;
    mimeType: string;
    receivedBytes: number;
    startedAt: number;
  } | null>(null);
  const activeSendTransferIdRef = useRef<number | null>(null);
  const receivedObjectUrlRef = useRef<string>("");

  const {
    setRoomCode,
    setConnectionStatus,
    setLastMessage,
    setSignalingConnected,
    setTransferMeta,
    setTransferProgress,
    setReceivedFile,
    clearReceivedFile,
  } = useTransferStore();

  const destroyPeer = useCallback(() => {
    if (peerRef.current) {
      peerRef.current.destroy();
      peerRef.current = null;
    }
    setIsPeerConnected(false);
    incomingChunksRef.current = [];
    incomingMetaRef.current = null;
  }, []);

  useEffect(
    () => () => {
      if (receivedObjectUrlRef.current) {
        URL.revokeObjectURL(receivedObjectUrlRef.current);
      }
    },
    [],
  );

  const updateProgress = useCallback(
    (bytesDone: number, bytesTotal: number, startedAt: number) => {
      const elapsedSec = Math.max((Date.now() - startedAt) / 1000, 0.001);
      const speedMbps = bytesDone / (1024 * 1024) / elapsedSec;
      const remainingBytes = Math.max(bytesTotal - bytesDone, 0);
      const etaSeconds = speedMbps > 0 ? remainingBytes / (speedMbps * 1024 * 1024) : 0;
      const progress = bytesTotal > 0 ? (bytesDone / bytesTotal) * 100 : 0;

      setTransferProgress({
        progress,
        transferredBytes: bytesDone,
        speedMbps,
        etaSeconds,
      });
    },
    [setTransferProgress],
  );

  const waitForBufferDrain = useCallback(async (peer: PeerInstance) => {
    const channel = getDataChannel(peer);
    if (!channel) return;
    if (channel.bufferedAmount <= HIGH_WATER_MARK) return;

    channel.bufferedAmountLowThreshold = LOW_WATER_MARK;
    await new Promise<void>((resolve) => {
      const timer = window.setInterval(() => {
        if (channel.bufferedAmount <= LOW_WATER_MARK) {
          window.clearInterval(timer);
          channel.removeEventListener("bufferedamountlow", onLow);
          resolve();
        }
      }, 20);

      const onLow = () => {
        if (channel.bufferedAmount <= LOW_WATER_MARK) {
          window.clearInterval(timer);
          channel.removeEventListener("bufferedamountlow", onLow);
          resolve();
        }
      };

      channel.addEventListener("bufferedamountlow", onLow);
    });
  }, []);

  const cancelIncomingFile = useCallback(
    (reason?: string) => {
      incomingChunksRef.current = [];
      incomingMetaRef.current = null;
      setTransferProgress({
        progress: 0,
        transferredBytes: 0,
        speedMbps: 0,
        etaSeconds: 0,
      });
      setConnectionStatus("connected");
      setLastMessage(reason ?? "Incoming transfer cancelled");
    },
    [setConnectionStatus, setLastMessage, setTransferProgress],
  );

  const finalizeIncomingFile = useCallback(() => {
    const incomingMeta = incomingMetaRef.current;
    if (!incomingMeta) return;
    if (incomingMeta.receivedBytes !== incomingMeta.size) {
      cancelIncomingFile("Transfer ended early. Received file is incomplete.");
      return;
    }

    const blob = new Blob(incomingChunksRef.current, {
      type: incomingMeta.mimeType || "application/octet-stream",
    });
    const downloadUrl = URL.createObjectURL(blob);
    if (receivedObjectUrlRef.current) {
      URL.revokeObjectURL(receivedObjectUrlRef.current);
    }
    receivedObjectUrlRef.current = downloadUrl;
    setReceivedFile({ name: incomingMeta.name, url: downloadUrl });

    setConnectionStatus("complete");
    setLastMessage(`Received ${incomingMeta.name}`);
    updateProgress(incomingMeta.size, incomingMeta.size, incomingMeta.startedAt);

    incomingChunksRef.current = [];
    incomingMetaRef.current = null;
  }, [
    cancelIncomingFile,
    setConnectionStatus,
    setLastMessage,
    setReceivedFile,
    updateProgress,
  ]);

  const createPeer = useCallback(
    (initiator: boolean, roomCode: string) => {
      destroyPeer();
      const socket = socketRef.current;
      if (!socket) return;

      const peer = new Peer({
        initiator,
        trickle: true,
        config: { iceServers: ICE_SERVERS },
      });

      peer.on("signal", (signal) => {
        const eventName = getSignalEventName(signal);
        socket.emit(eventName, { roomCode, [eventName === "ice-candidate" ? "candidate" : eventName]: signal });
      });

      peer.on("connect", () => {
        const channel = getDataChannel(peer);
        if (channel) {
          channel.binaryType = "arraybuffer";
        }
        setIsPeerConnected(true);
        setConnectionStatus("connected");
        setLastMessage("Data channel connected");
      });

      peer.on("data", (data) => {
        const normalized = data as string | ArrayBuffer | Uint8Array;
        if (typeof normalized === "string") return;

        const control = parsePacket(normalized);
        if (control) {

          if (control.type === "TEXT") {
            setLastMessage(`Peer: ${control.payload}`);
            return;
          }

          if (control.type === "FILE_META") {
            if (incomingMetaRef.current) {
              setLastMessage("Already receiving a file. Ignoring new transfer.");
              return;
            }
            incomingChunksRef.current = [];
            incomingMetaRef.current = {
              transferId: control.payload.transferId,
              name: control.payload.name,
              size: control.payload.size,
              mimeType: control.payload.mimeType,
              receivedBytes: 0,
              startedAt: Date.now(),
            };
            setConnectionStatus("transferring");
            setTransferMeta({
              fileName: control.payload.name,
              fileSize: control.payload.size,
              fileType: control.payload.mimeType,
            });
            setLastMessage(`Receiving ${control.payload.name}`);
            updateProgress(0, control.payload.size, Date.now());
            return;
          }

          if (control.type === "FILE_CHUNK") {
            const incomingMeta = incomingMetaRef.current;
            if (!incomingMeta) return;
            if (incomingMeta.transferId !== control.payload.transferId) return;
            const copy = new Uint8Array(control.payload.chunk.byteLength);
            copy.set(control.payload.chunk);
            incomingChunksRef.current.push(copy.buffer);
            incomingMeta.receivedBytes += copy.byteLength;
            updateProgress(
              incomingMeta.receivedBytes,
              incomingMeta.size,
              incomingMeta.startedAt,
            );
            return;
          }

          if (control.type === "FILE_END") {
            if (!incomingMetaRef.current) return;
            if (incomingMetaRef.current.transferId !== control.payload.transferId) {
              return;
            }
            finalizeIncomingFile();
            return;
          }

          if (control.type === "FILE_CANCEL") {
            if (
              incomingMetaRef.current &&
              incomingMetaRef.current.transferId === control.payload.transferId
            ) {
              cancelIncomingFile(control.payload.reason ?? "Peer cancelled transfer");
            }
          }

          return;
        }
      });

      peer.on("close", () => {
        setIsPeerConnected(false);
        setConnectionStatus("waiting");
        setLastMessage("Peer disconnected");
      });

      peer.on("error", () => {
        setIsPeerConnected(false);
        setConnectionStatus("waiting");
      });

      peerRef.current = peer;
    },
    [
      destroyPeer,
      cancelIncomingFile,
      finalizeIncomingFile,
      setConnectionStatus,
      setLastMessage,
    setTransferMeta,
      updateProgress,
    ],
  );

  useEffect(() => {
    const socket = io(getSignalingUrl(), { transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("connect", () => setSignalingConnected(true));
    socket.on("disconnect", () => {
      setSignalingConnected(false);
      setConnectionStatus("idle");
      destroyPeer();
    });

    socket.on("peer-joined", () => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return;
      createPeer(true, roomCode);
    });

    socket.on("offer", ({ offer }) => {
      const roomCode = roomCodeRef.current;
      if (!roomCode) return;
      if (!peerRef.current) createPeer(false, roomCode);
      peerRef.current?.signal(offer);
    });

    socket.on("answer", ({ answer }) => {
      peerRef.current?.signal(answer);
    });

    socket.on("ice-candidate", ({ candidate }) => {
      if (peerRef.current && candidate) {
        peerRef.current.signal(candidate);
      }
    });

    socket.on("peer-left", () => {
      destroyPeer();
      setConnectionStatus("waiting");
      setLastMessage("Peer left the room");
    });

    return () => {
      destroyPeer();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [createPeer, destroyPeer, setConnectionStatus, setLastMessage, setSignalingConnected]);

  const createRoom = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    socket.emit("create-room", (response: { ok: boolean; roomCode?: string }) => {
      if (!response.ok || !response.roomCode) return;
      roomCodeRef.current = response.roomCode;
      setRoomCode(response.roomCode);
      setConnectionStatus("waiting");
      setLastMessage("Room created. Waiting for peer...");
    });
  }, [setConnectionStatus, setLastMessage, setRoomCode]);

  const joinRoom = useCallback(
    (roomCode: string) => {
      const socket = socketRef.current;
      if (!socket) return;
      socket.emit(
        "join-room",
        { roomCode },
        (response: { ok: boolean; error?: string; roomCode?: string }) => {
          if (!response.ok || !response.roomCode) {
            setLastMessage(response.error ?? "Unable to join room");
            return;
          }

          roomCodeRef.current = response.roomCode;
          setRoomCode(response.roomCode);
          setConnectionStatus("waiting");
          setLastMessage("Joined room. Negotiating connection...");
          createPeer(false, response.roomCode);
        },
      );
    },
    [createPeer, setConnectionStatus, setLastMessage, setRoomCode],
  );

  const leaveRoom = useCallback(() => {
    const socket = socketRef.current;
    const roomCode = roomCodeRef.current;
    if (socket && roomCode) {
      socket.emit("leave-room", { roomCode });
    }
    roomCodeRef.current = "";
    destroyPeer();
    clearReceivedFile();
    setRoomCode("");
    setTransferMeta(null);
    setTransferProgress({
      progress: 0,
      transferredBytes: 0,
      speedMbps: 0,
      etaSeconds: 0,
    });
    setConnectionStatus("idle");
    setLastMessage("Left room. Join another room to continue.");
  }, [
    clearReceivedFile,
    destroyPeer,
    setConnectionStatus,
    setLastMessage,
    setRoomCode,
    setTransferMeta,
    setTransferProgress,
  ]);

  const sendMessage = useCallback(
    (text: string) => {
      const peer = peerRef.current;
      if (!peer || !text.trim()) return;
      peer.send(buildTextPacket(text.trim()));
      setLastMessage(`You: ${text.trim()}`);
    },
    [setLastMessage],
  );

  const sendFile = useCallback(
    async (file: File) => {
      const peer = peerRef.current;
      if (!peer || !file) return;
      if (!peer.connected) {
        setLastMessage("Peer not connected yet");
        return;
      }
      if (activeSendTransferIdRef.current) {
        setLastMessage("A file transfer is already in progress");
        return;
      }

      const startedAt = Date.now();
      const transferId = createTransferId();
      activeSendTransferIdRef.current = transferId;
      setIsSending(true);
      setConnectionStatus("transferring");
      setLastMessage(`Sending ${file.name}`);
      clearReceivedFile();
      setTransferMeta({
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type,
      });

      try {
        peer.send(
          buildFileMetaPacket({
            transferId,
            name: file.name,
            size: file.size,
            mimeType: file.type,
          }),
        );

        let offset = 0;
        while (offset < file.size) {
          if (activeSendTransferIdRef.current !== transferId) {
            return;
          }
          const end = Math.min(offset + CHUNK_SIZE, file.size);
          const slice = file.slice(offset, end);
          const buffer = await readSliceAsArrayBuffer(slice);
          await waitForBufferDrain(peer);
          peer.send(buildFileChunkPacket(transferId, buffer));
          offset = end;
          updateProgress(offset, file.size, startedAt);
        }

        peer.send(buildFileEndPacket(transferId));

        setConnectionStatus("connected");
        setLastMessage(`Sent ${file.name}. Ready for next file.`);
        updateProgress(file.size, file.size, startedAt);
      } catch {
        setConnectionStatus("connected");
        setLastMessage("File transfer failed. Please retry.");
      } finally {
        if (activeSendTransferIdRef.current === transferId) {
          activeSendTransferIdRef.current = null;
        }
        setIsSending(false);
      }
    },
    [
      clearReceivedFile,
      setConnectionStatus,
      setLastMessage,
      setTransferMeta,
      updateProgress,
      waitForBufferDrain,
    ],
  );

  const cancelSend = useCallback(() => {
    const peer = peerRef.current;
    const transferId = activeSendTransferIdRef.current;
    if (!peer || !transferId) return;

    peer.send(buildFileCancelPacket(transferId, "Cancelled by sender"));
    activeSendTransferIdRef.current = null;
    setIsSending(false);
    setTransferProgress({
      progress: 0,
      transferredBytes: 0,
      speedMbps: 0,
      etaSeconds: 0,
    });
    setConnectionStatus("connected");
    setLastMessage("Transfer cancelled");
  }, [setConnectionStatus, setLastMessage, setTransferProgress]);

  return {
    createRoom,
    joinRoom,
    sendMessage,
    leaveRoom,
    sendFile,
    cancelSend,
    isSending,
    isPeerConnected,
  };
}
