import { useEffect, useRef, useState } from "react";
import { PhoneOff, Mic, MicOff, Video, VideoOff } from "lucide-react";

// STUN + free TURN servers (Open Relay) — required for production NAT traversal
const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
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
};

export default function VideoCall({ socket, room, username, isInitiator, incomingOffer, incomingCaller, onEndCall }) {
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [remoteStream, setRemoteStream] = useState(null);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const iceCandidateBuffer = useRef([]);
  const remoteDescSet = useRef(false);

  // Attach remote stream to video element whenever it changes
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const flushIceCandidates = async () => {
    for (const candidate of iceCandidateBuffer.current) {
      try {
        await peerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.error("ICE flush error:", e);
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

  useEffect(() => {
    const cleanupFns = [];

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then(async (currentStream) => {
        localStreamRef.current = currentStream;
        if (localVideoRef.current) localVideoRef.current.srcObject = currentStream;

        const peer = new RTCPeerConnection(ICE_SERVERS);
        peerRef.current = peer;

        // Add local tracks to peer
        currentStream.getTracks().forEach((track) => peer.addTrack(track, currentStream));

        // Remote track — store in state so useEffect above can safely set srcObject
        peer.ontrack = (event) => {
          console.log("ontrack fired", event.streams);
          setRemoteStream(event.streams[0]);
        };

        // Send ICE candidates to signaling server
        peer.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit("ice_candidate", { room, candidate: event.candidate });
          }
        };

        peer.onconnectionstatechange = () => {
          console.log("Connection state:", peer.connectionState);
        };

        // ── Signaling ──
        if (isInitiator) {
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);
          socket.emit("call_user", { room, offer, from: username });
        } else if (incomingOffer) {
          await peer.setRemoteDescription(new RTCSessionDescription(incomingOffer));
          remoteDescSet.current = true;
          await flushIceCandidates();
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          socket.emit("answer_call", { room, answer, to: incomingCaller });
        }

        const handleAnswer = async (data) => {
          if (isInitiator && data.answer && peerRef.current) {
            await peerRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
            remoteDescSet.current = true;
            await flushIceCandidates();
          }
        };

        const handleIce = async (data) => {
          if (!data.candidate) return;
          if (remoteDescSet.current && peerRef.current) {
            try {
              await peerRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
            } catch (e) {
              console.error("ICE error:", e);
            }
          } else {
            iceCandidateBuffer.current.push(data.candidate);
          }
        };

        const handleEnd = () => stopAll();

        socket.on("answer_call", handleAnswer);
        socket.on("ice_candidate", handleIce);
        socket.on("end_call", handleEnd);

        cleanupFns.push(() => {
          socket.off("answer_call", handleAnswer);
          socket.off("ice_candidate", handleIce);
          socket.off("end_call", handleEnd);
        });
      })
      .catch((err) => {
        console.error("getUserMedia error:", err);
        onEndCall();
      });

    return () => {
      cleanupFns.forEach((fn) => fn());
      stopAll();
    };
  }, []);

  const terminateCall = () => {
    socket.emit("end_call", { room });
    stopAll();
  };

  const toggleMute = () => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.enabled = isMuted;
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

  return (
    <div className="absolute inset-x-0 inset-y-0 z-50 bg-chat-bg/95 backdrop-blur-xl flex flex-col items-center justify-center p-4">
      <div className="relative w-full max-w-3xl aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/10 ring-1 ring-white/5">
        {/* Remote video — always rendered so ref is available immediately */}
        <video
          playsInline
          ref={remoteVideoRef}
          autoPlay
          className={`w-full h-full object-cover transition-opacity duration-500 ${remoteStream ? "opacity-100" : "opacity-0"}`}
        />

        {!remoteStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-gray-400 font-medium">
              {isInitiator ? "Calling peer..." : "Connecting..."}
            </p>
          </div>
        )}

        {/* Local PiP */}
        <div className="absolute bottom-4 right-4 w-32 aspect-video bg-gray-900 rounded-xl overflow-hidden shadow-2xl border-2 border-white/20 z-10">
          <video
            playsInline
            muted
            ref={localVideoRef}
            autoPlay
            className="w-full h-full object-cover"
            style={{ transform: "scaleX(-1)" }}
          />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-8 flex items-center space-x-6">
        <button
          onClick={toggleMute}
          className={`p-4 rounded-full transition-all ${
            isMuted ? "bg-red-500/20 text-red-500 hover:bg-red-500/30" : "bg-chat-surface text-white hover:bg-white/10"
          }`}
        >
          {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <button
          onClick={terminateCall}
          className="p-5 bg-red-600 hover:bg-red-500 rounded-full text-white shadow-lg shadow-red-500/30 transform transition-transform hover:scale-105"
        >
          <PhoneOff className="w-8 h-8" />
        </button>

        <button
          onClick={toggleVideo}
          className={`p-4 rounded-full transition-all ${
            isVideoOff ? "bg-red-500/20 text-red-500 hover:bg-red-500/30" : "bg-chat-surface text-white hover:bg-white/10"
          }`}
        >
          {isVideoOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
        </button>
      </div>
    </div>
  );
}
