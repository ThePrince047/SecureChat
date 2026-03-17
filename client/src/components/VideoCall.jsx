import { useEffect, useRef, useState } from "react";
import { PhoneOff, Mic, MicOff, Video, VideoOff } from "lucide-react";

// STUN + TURN servers for NAT traversal.
// Uses multiple providers so at least one relay works across different networks.
const ICE_SERVERS = {
  iceServers: [
    // Google STUN (works for non-symmetric NAT)
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" },
    // FreeST UN / FreeTURN — reliable free relay for cross-network calls
    {
      urls: [
        "turn:freestun.net:3479",
        "turns:freestun.net:5350",
      ],
      username: "free",
      credential: "free",
    },
    // Open Relay (backup)
    {
      urls: [
        "turn:openrelay.metered.ca:80",
        "turn:openrelay.metered.ca:443",
        "turns:openrelay.metered.ca:443",
      ],
      username: "openrelayproject",
      credential: "openrelayproject",
    },
  ],
  iceCandidatePoolSize: 10,
  bundlePolicy: "max-bundle",
  rtcpMuxPolicy: "require",
};

export default function VideoCall({
  socket,
  room,
  username,
  isInitiator,
  incomingOffer,
  incomingCaller,
  onEndCall,
}) {
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [remoteStream, setRemoteStream] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState("connecting"); // 'connecting' | 'connected' | 'failed'

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const iceCandidateBuffer = useRef([]);
  const remoteDescSet = useRef(false);
  const offerSent = useRef(false); // guard against duplicate offers
  const cleanupRef = useRef(null);

  // Attach remote stream to video element whenever it changes
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const flushIceCandidates = async () => {
    const peer = peerRef.current;
    if (!peer) return;
    for (const candidate of iceCandidateBuffer.current) {
      try {
        await peer.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn("ICE flush error:", e);
      }
    }
    iceCandidateBuffer.current = [];
  };

  const stopAll = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }
    onEndCall();
  };

  const terminateCall = () => {
    socket.emit("end_call", { room });
    stopAll();
  };

  useEffect(() => {
    let isMounted = true;

    const setup = async () => {
      let stream;
      try {
        // Try video+audio first, fall back to audio-only
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch {
          console.warn("Video unavailable, falling back to audio-only.");
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      } catch (err) {
        console.error("getUserMedia error:", err);
        if (isMounted) onEndCall();
        return;
      }

      if (!isMounted) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const peer = new RTCPeerConnection(ICE_SERVERS);
      peerRef.current = peer;

      stream.getTracks().forEach((track) => peer.addTrack(track, stream));

      // Remote track
      peer.ontrack = (event) => {
        if (isMounted) {
          console.log("ontrack fired", event.streams);
          setRemoteStream(event.streams[0]);
          setConnectionStatus("connected");
        }
      };

      peer.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice_candidate", { room, candidate: event.candidate });
        }
      };

      peer.onconnectionstatechange = () => {
        const state = peer.connectionState;
        console.log("[WebRTC] Connection state:", state);
        if (state === "connected") {
          if (isMounted) setConnectionStatus("connected");
        } else if (state === "failed" || state === "closed") {
          if (isMounted) {
            setConnectionStatus("failed");
            setTimeout(() => {
              if (isMounted) terminateCall();
            }, 1500);
          }
        }
        // 'disconnected' is often transient (network hiccup), don't end immediately
      };

      peer.oniceconnectionstatechange = () => {
        const iceState = peer.iceConnectionState;
        console.log("[WebRTC] ICE state:", iceState);
        if (iceState === "failed") {
          console.warn("[WebRTC] ICE failed — restarting ICE and retrying TURN relay...");
          // restartIce triggers new candidate gathering using TURN
          peer.restartIce?.();
          // Initiator must send a new offer to drive the re-negotiation
          if (isInitiator && peer.signalingState === "stable") {
            peer.createOffer({ iceRestart: true })
              .then((offer) => peer.setLocalDescription(offer))
              .then(() => socket.emit("call_user", { room, offer: peer.localDescription, from: username }))
              .catch((e) => console.error("[WebRTC] ICE restart offer failed:", e));
          }
        }
      };

      peer.onicegatheringstatechange = () => {
        console.log("[WebRTC] ICE gathering state:", peer.iceGatheringState);
      };

      // Initiator: create offer once
      if (isInitiator && !offerSent.current) {
        offerSent.current = true;
        try {
          const offer = await peer.createOffer({
            offerToReceiveVideo: true,
            offerToReceiveAudio: true,
          });
          await peer.setLocalDescription(offer);
          socket.emit("call_user", { room, offer, from: username });
        } catch (err) {
          console.error("Offer creation error:", err);
        }
      }

      // Receiver: set remote description + create answer
      if (!isInitiator && incomingOffer) {
        try {
          await peer.setRemoteDescription(new RTCSessionDescription(incomingOffer));
          remoteDescSet.current = true;
          await flushIceCandidates();
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          socket.emit("answer_call", { room, answer, to: incomingCaller });
        } catch (err) {
          console.error("Answer creation error:", err);
        }
      }

      // ── Socket event handlers ──────────────────────────────────────────────

      const handleAnswer = async (data) => {
        if (!isInitiator || !data.answer || !peerRef.current) return;
        // Avoid setting remote description if already set
        if (peerRef.current.signalingState === "have-local-offer") {
          try {
            await peerRef.current.setRemoteDescription(
              new RTCSessionDescription(data.answer)
            );
            remoteDescSet.current = true;
            await flushIceCandidates();
          } catch (err) {
            console.warn("setRemoteDescription (answer) error:", err);
          }
        }
      };

      const handleIce = async (data) => {
        if (!data.candidate) return;
        if (remoteDescSet.current && peerRef.current) {
          try {
            await peerRef.current.addIceCandidate(
              new RTCIceCandidate(data.candidate)
            );
          } catch (e) {
            console.warn("ICE candidate error:", e);
          }
        } else {
          iceCandidateBuffer.current.push(data.candidate);
        }
      };

      const handleEnd = () => {
        if (isMounted) stopAll();
      };

      // Handle mid-call re-offers (ICE restart from initiator side)
      const handleCallUser = async (data) => {
        if (!isInitiator && data.offer && peerRef.current) {
          console.log("[WebRTC] Received re-offer for ICE restart");
          try {
            await peerRef.current.setRemoteDescription(
              new RTCSessionDescription(data.offer)
            );
            remoteDescSet.current = true;
            await flushIceCandidates();
            const answer = await peerRef.current.createAnswer();
            await peerRef.current.setLocalDescription(answer);
            socket.emit("answer_call", { room, answer, to: data.from });
          } catch (err) {
            console.warn("[WebRTC] Re-offer handling error:", err);
          }
        }
      };

      socket.on("answer_call", handleAnswer);
      socket.on("ice_candidate", handleIce);
      socket.on("end_call", handleEnd);
      socket.on("call_user", handleCallUser);

      cleanupRef.current = () => {
        socket.off("answer_call", handleAnswer);
        socket.off("ice_candidate", handleIce);
        socket.off("end_call", handleEnd);
        socket.off("call_user", handleCallUser);
      };
    };

    setup();

    return () => {
      isMounted = false;
      cleanupRef.current?.();
      // Only stop tracks; don't call onEndCall from cleanup to avoid double-firing
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (peerRef.current) {
        peerRef.current.close();
        peerRef.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMute = () => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = isMuted; // toggle: if was muted, enable; if was on, disable
      setIsMuted(!isMuted);
    }
  };

  const toggleVideo = () => {
    const videoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = isVideoOff;
      setIsVideoOff(!isVideoOff);
    }
  };

  const statusLabel = () => {
    if (connectionStatus === "failed") return "Connection lost. Ending call...";
    if (connectionStatus === "connected") return null;
    return isInitiator ? "Calling peer..." : "Connecting...";
  };

  return (
    <div className="absolute inset-x-0 inset-y-0 z-50 bg-chat-bg/95 backdrop-blur-xl flex flex-col items-center justify-center p-4">
      {/* Remote Video (Main) */}
      <div className="relative w-full max-w-3xl aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/10 ring-1 ring-white/5">
        <video
          playsInline
          ref={remoteVideoRef}
          autoPlay
          className={`w-full h-full object-cover transition-opacity duration-500 ${remoteStream ? "opacity-100" : "opacity-0"}`}
        />

        {!remoteStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            {connectionStatus === "failed" ? (
              <>
                <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center">
                  <PhoneOff className="w-8 h-8 text-red-400" />
                </div>
                <p className="text-red-400 font-medium">{statusLabel()}</p>
              </>
            ) : (
              <>
                <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-gray-400 font-medium">{statusLabel()}</p>
              </>
            )}
          </div>
        )}

        {/* Connection quality indicator when connected */}
        {remoteStream && connectionStatus === "connected" && (
          <div className="absolute top-3 left-3 bg-black/50 backdrop-blur-sm rounded-full px-3 py-1 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
            <span className="text-xs text-green-400 font-medium">Live</span>
          </div>
        )}

        {/* Local Video (PiP) */}
        <div className="absolute bottom-4 right-4 w-32 aspect-video bg-gray-900 rounded-xl overflow-hidden shadow-2xl border-2 border-white/20 z-10">
          <video
            playsInline
            muted
            ref={localVideoRef}
            autoPlay
            className="w-full h-full object-cover"
            style={{ transform: "scaleX(-1)" }}
          />
          {isVideoOff && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-900">
              <VideoOff className="w-6 h-6 text-gray-500" />
            </div>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="mt-8 flex items-center space-x-6">
        <button
          onClick={toggleMute}
          className={`p-4 rounded-full transition-all ${
            isMuted
              ? "bg-red-500/20 text-red-500 hover:bg-red-500/30"
              : "bg-chat-surface text-white hover:bg-white/10"
          }`}
          title={isMuted ? "Unmute" : "Mute"}
        >
          {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <button
          onClick={terminateCall}
          className="p-5 bg-red-600 hover:bg-red-500 rounded-full text-white shadow-lg shadow-red-500/30 transform transition-transform hover:scale-105"
          title="End call"
        >
          <PhoneOff className="w-8 h-8" />
        </button>

        <button
          onClick={toggleVideo}
          className={`p-4 rounded-full transition-all ${
            isVideoOff
              ? "bg-red-500/20 text-red-500 hover:bg-red-500/30"
              : "bg-chat-surface text-white hover:bg-white/10"
          }`}
          title={isVideoOff ? "Turn video on" : "Turn video off"}
        >
          {isVideoOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
        </button>
      </div>
    </div>
  );
}
