import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Headphones,
  LogOut,
  PhoneCall,
  Users,
  MessageCircle,
  PhoneIncoming,
  Settings,
  Plus,
  PanelLeft,
  WifiOff,
  X
} from 'lucide-react';
import { apiFetch, createSocket } from './api';
import AuthScreen from './components/AuthScreen';
import ChatPanel from './components/ChatPanel';
import CallStage from './components/CallStage';
import ProfileModal from './components/ProfileModal';
import CreateChannelModal from './components/CreateChannelModal';
import {
  playJoinSound,
  playLeaveSound,
  playMessageSound,
  playMuteSound,
  playReactionSound,
  playRingSound
} from './utils/sounds';

const DEFAULT_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

async function applyVideoBitrateCap(sender, maxBitrateBps) {
  if (!sender || typeof sender.getParameters !== 'function') return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = maxBitrateBps;
    params.degradationPreference = 'maintain-framerate';
    await sender.setParameters(params);
  } catch {
    // Some browsers do not allow modifying certain parameters
  }
}

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('minicord_token'));
  const [authChecking, setAuthChecking] = useState(true);
  const [socketConnected, setSocketConnected] = useState(true);

  const [channels, setChannels] = useState([]);
  const [users, setUsers] = useState([]);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [voiceRooms, setVoiceRooms] = useState({});

  // Active text/DM view & unread badges
  const [activeChannelId, setActiveChannelId] = useState('general');
  const [activeDmUser, setActiveDmUser] = useState(null);
  const [messagesByChannel, setMessagesByChannel] = useState({});
  const [unreadByChannel, setUnreadByChannel] = useState({});
  const [typingByChannel, setTypingByChannel] = useState({});
  const [showMembers, setShowMembers] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showSidebar, setShowSidebar] = useState(true);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [createChannelType, setCreateChannelType] = useState(null);

  // Voice / Call state
  const [activeVoiceRoomId, setActiveVoiceRoomId] = useState(null);
  const [viewMode, setViewMode] = useState('chat'); // 'chat' | 'call'
  const [remotePeer, setRemotePeer] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [pingMs, setPingMs] = useState(null);
  const [connectionState, setConnectionState] = useState('new');
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [reactions, setReactions] = useState([]);
  const [incomingCall, setIncomingCall] = useState(null);
  const [toastError, setToastError] = useState('');

  // Refs for WebRTC Perfect Negotiation & live state inside socket callbacks
  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const iceConfigRef = useRef(DEFAULT_ICE_CONFIG);
  const audioSenderRef = useRef(null);
  const videoSenderRef = useRef(null);
  const screenAudioSenderRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const iceRestartCountRef = useRef(0);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const remoteSocketIdRef = useRef(null);
  const activeVoiceRoomRef = useRef(null);
  const activeChannelRef = useRef('general');
  const viewModeRef = useRef('chat');
  const pingTimerRef = useRef(null);

  useEffect(() => {
    activeVoiceRoomRef.current = activeVoiceRoomId;
  }, [activeVoiceRoomId]);

  useEffect(() => {
    activeChannelRef.current = activeChannelId;
  }, [activeChannelId]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const showError = (msg) => {
    setToastError(msg);
    setTimeout(() => setToastError(''), 4000);
  };

  // Verify existing token on mount
  useEffect(() => {
    if (!token) {
      setAuthChecking(false);
      return;
    }
    apiFetch('/api/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => {
        localStorage.removeItem('minicord_token');
        setToken(null);
      })
      .finally(() => setAuthChecking(false));
  }, [token]);

  // Keep Render Free awake while user actively has the tab open
  useEffect(() => {
    if (!user) return;
    const keepAlive = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetch('/api/health').catch(() => {});
      }
    }, 4 * 60 * 1000);
    return () => clearInterval(keepAlive);
  }, [user]);

  // Cleanup WebRTC resources
  const cleanupCallMedia = useCallback(() => {
    clearInterval(pingTimerRef.current);
    pingTimerRef.current = null;
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    audioSenderRef.current = null;
    videoSenderRef.current = null;
    screenAudioSenderRef.current = null;
    pendingCandidatesRef.current = [];
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    iceRestartCountRef.current = 0;

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteSocketIdRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setRemotePeer(null);
    setScreenOn(false);
    setCamOn(false);
    setHandRaised(false);
    setPingMs(null);
    setConnectionState('new');
  }, []);

  const startStatsPolling = useCallback((pc) => {
    clearInterval(pingTimerRef.current);
    pingTimerRef.current = setInterval(async () => {
      if (!pc || pc.connectionState === 'closed') return;
      try {
        const stats = await pc.getStats();
        let rtt = null;
        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            report.state === 'succeeded' &&
            report.currentRoundTripTime != null
          ) {
            rtt = Math.round(report.currentRoundTripTime * 1000);
          }
        });
        if (rtt !== null) setPingMs(rtt);
      } catch {
        // ignore stats error
      }
    }, 2000);
  }, []);

  const sendOffer = useCallback(async (pc, targetSocketId, roomId, options = {}) => {
    if (!pc || !targetSocketId || !roomId || pc.signalingState === 'closed') return;
    try {
      makingOfferRef.current = true;
      const offer = await pc.createOffer(options);
      if (pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      socketRef.current?.emit('webrtc-offer', {
        targetSocketId,
        offer: pc.localDescription,
        roomId
      });
    } catch (err) {
      console.error('Offer error:', err);
    } finally {
      makingOfferRef.current = false;
    }
  }, []);

  const createPeerConnection = useCallback(
    (targetSocketId, roomId, isOfferer = false) => {
      if (pcRef.current) {
        pcRef.current.close();
      }
      const pc = new RTCPeerConnection(iceConfigRef.current);
      pcRef.current = pc;
      audioSenderRef.current = null;
      videoSenderRef.current = null;
      screenAudioSenderRef.current = null;
      pendingCandidatesRef.current = [];
      makingOfferRef.current = false;
      ignoreOfferRef.current = false;
      iceRestartCountRef.current = 0;
      remoteSocketIdRef.current = targetSocketId;
      setConnectionState('connecting');

      const localAudioTracks = localStreamRef.current?.getAudioTracks() || [];
      const localVideoTracks = localStreamRef.current?.getVideoTracks() || [];

      if (localAudioTracks.length > 0) {
        audioSenderRef.current = pc.addTrack(localAudioTracks[0], localStreamRef.current);
      } else if (isOfferer) {
        const audioTransceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
        audioSenderRef.current = audioTransceiver.sender;
      }

      if (localVideoTracks.length > 0) {
        videoSenderRef.current = pc.addTrack(localVideoTracks[0], localStreamRef.current);
      } else if (isOfferer) {
        const videoTransceiver = pc.addTransceiver('video', { direction: 'sendrecv' });
        videoSenderRef.current = videoTransceiver.sender;
      }

      const inboundStream = new MediaStream();
      setRemoteStream(inboundStream);

      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
            ? [event.track]
            : [];

        incomingTracks.forEach((track) => {
          const already = inboundStream.getTracks().some((t) => t.id === track.id);
          if (!already) {
            inboundStream.addTrack(track);
          }
          track.onended = () => {
            inboundStream.removeTrack(track);
            setRemoteStream(new MediaStream(inboundStream.getTracks()));
          };
        });
        setRemoteStream(new MediaStream(inboundStream.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('webrtc-ice-candidate', {
            targetSocketId,
            candidate: event.candidate,
            roomId
          });
        }
      };

      // Self-healing ICE restart on brief network drops
      pc.oniceconnectionstatechange = () => {
        if (
          pc.iceConnectionState === 'failed' &&
          iceRestartCountRef.current < 3 &&
          remoteSocketIdRef.current === targetSocketId
        ) {
          iceRestartCountRef.current += 1;
          setConnectionState('disconnected');
          sendOffer(pc, targetSocketId, roomId, { iceRestart: true });
        }
      };

      pc.onconnectionstatechange = () => {
        setConnectionState(pc.connectionState);
        if (pc.connectionState === 'connected') {
          iceRestartCountRef.current = 0;
          startStatsPolling(pc);
        }
      };

      return pc;
    },
    [sendOffer, startStatsPolling]
  );

  const flushPendingCandidates = async (pc) => {
    while (pendingCandidatesRef.current.length > 0) {
      const candidate = pendingCandidatesRef.current.shift();
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        if (!ignoreOfferRef.current) {
          console.error('Queued ICE error:', err);
        }
      }
    }
  };

  // Load initial data + setup Socket.IO when authenticated
  useEffect(() => {
    if (!user || !token) return;

    const refreshAppData = () => {
      Promise.all([
        apiFetch('/api/channels'),
        apiFetch('/api/users'),
        apiFetch('/api/ice-servers').catch(() => DEFAULT_ICE_CONFIG)
      ])
        .then(([chData, uData, iceData]) => {
          setChannels(chData.channels || []);
          setVoiceRooms(chData.voiceRooms || {});
          setUsers(uData.users || []);
          if (iceData?.iceServers?.length) {
            iceConfigRef.current = { iceServers: iceData.iceServers };
          }
        })
        .catch((err) => console.error(err));
    };

    refreshAppData();

    const socket = createSocket(token);
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
      refreshAppData();
      if (activeChannelRef.current) {
        socket.emit('join-text-channel', { channelId: activeChannelRef.current });
      }
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('presence-update', ({ onlineUserIds: ids, voiceRooms: rooms }) => {
      setOnlineUserIds(ids || []);
      setVoiceRooms(rooms || {});
      apiFetch('/api/users')
        .then((d) => setUsers(d.users || []))
        .catch(() => {});
    });

    socket.on('channels-updated', ({ channels: updated }) => {
      if (updated) setChannels(updated);
    });

    socket.on('new-message', (msg) => {
      setMessagesByChannel((prev) => {
        const list = prev[msg.channelId] || [];
        if (list.some((m) => m.id === msg.id)) return prev;
        return { ...prev, [msg.channelId]: [...list, msg] };
      });

      if (msg.userId !== user.id) {
        playMessageSound();
        const isCurrentlyViewingChannel =
          viewModeRef.current === 'chat' && activeChannelRef.current === msg.channelId;
        if (!isCurrentlyViewingChannel) {
          setUnreadByChannel((prev) => ({
            ...prev,
            [msg.channelId]: (prev[msg.channelId] || 0) + 1
          }));
        }
      }
    });

    socket.on('message-deleted', ({ channelId, messageId }) => {
      setMessagesByChannel((prev) => ({
        ...prev,
        [channelId]: (prev[channelId] || []).filter((m) => m.id !== messageId)
      }));
    });

    socket.on('message-reactions-updated', ({ channelId, messageId, reactions: nextReactions }) => {
      setMessagesByChannel((prev) => ({
        ...prev,
        [channelId]: (prev[channelId] || []).map((m) =>
          m.id === messageId ? { ...m, reactions: nextReactions } : m
        )
      }));
    });

    socket.on('user-typing', ({ channelId, userId, displayName, isTyping }) => {
      if (userId === user.id) return;
      setTypingByChannel((prev) => {
        const current = new Set(prev[channelId] || []);
        if (isTyping) current.add(displayName);
        else current.delete(displayName);
        return { ...prev, [channelId]: Array.from(current) };
      });
    });

    socket.on('voice-room-error', ({ error }) => {
      showError(error);
      cleanupCallMedia();
      setActiveVoiceRoomId(null);
      setViewMode('chat');
    });

    socket.on('voice-room-joined', async ({ roomId, peers }) => {
      apiFetch(`/api/messages/${encodeURIComponent(roomId)}`)
        .then((d) =>
          setMessagesByChannel((prev) => ({
            ...prev,
            [roomId]: d.messages || []
          }))
        )
        .catch(() => {});

      if (peers && peers.length > 0) {
        const existingPeer = peers[0];
        setRemotePeer(existingPeer);
        const pc = createPeerConnection(existingPeer.socketId, roomId, true);
        await sendOffer(pc, existingPeer.socketId, roomId);
      }
    });

    socket.on('voice-peer-joined', ({ peer }) => {
      playJoinSound();
      setRemotePeer(peer);
    });

    socket.on('voice-peer-state', ({ peer }) => {
      setRemotePeer(peer);
    });

    socket.on('voice-peer-left', () => {
      playLeaveSound();
      clearInterval(pingTimerRef.current);
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      audioSenderRef.current = null;
      videoSenderRef.current = null;
      screenAudioSenderRef.current = null;
      pendingCandidatesRef.current = [];
      remoteSocketIdRef.current = null;
      setRemotePeer(null);
      setRemoteStream(null);
      setPingMs(null);
      setConnectionState('new');
    });

    // Perfect Negotiation offer handler (prevents glare collisions if both toggle Cam/Screen at once)
    socket.on('webrtc-offer', async ({ fromSocketId, offer, roomId }) => {
      let pc = pcRef.current;
      if (!pc || remoteSocketIdRef.current !== fromSocketId || pc.signalingState === 'closed') {
        pc = createPeerConnection(fromSocketId, roomId, false);
      }

      const isPolite = (socket.id || '') < fromSocketId;
      const offerCollision = makingOfferRef.current || pc.signalingState !== 'stable';
      ignoreOfferRef.current = !isPolite && offerCollision;
      if (ignoreOfferRef.current) {
        return;
      }

      try {
        if (offerCollision) {
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }),
            pc.setRemoteDescription(new RTCSessionDescription(offer))
          ]);
        } else {
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
        }

        // Capture transceivers created by remote offer
        for (const t of pc.getTransceivers()) {
          if (!videoSenderRef.current && (t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video')) {
            videoSenderRef.current = t.sender;
          }
          if (!audioSenderRef.current && (t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio')) {
            audioSenderRef.current = t.sender;
          }
        }

        await flushPendingCandidates(pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc-answer', {
          targetSocketId: fromSocketId,
          answer: pc.localDescription,
          roomId
        });
      } catch (err) {
        console.error('Handle offer error:', err);
      }
    });

    socket.on('webrtc-answer', async ({ answer }) => {
      const pc = pcRef.current;
      if (!pc || pc.signalingState !== 'have-local-offer') return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushPendingCandidates(pc);
      } catch (err) {
        console.error('Handle answer error:', err);
      }
    });

    socket.on('webrtc-ice-candidate', async ({ candidate }) => {
      if (!candidate) return;
      const pc = pcRef.current;
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          if (!ignoreOfferRef.current) {
            console.error('ICE error:', err);
          }
        }
      } else {
        pendingCandidatesRef.current.push(candidate);
      }
    });

    socket.on('call-reaction', (reaction) => {
      playReactionSound(reaction.emoji);
      setReactions((prev) => [...prev, reaction]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
      }, 2300);
    });

    socket.on('dm-call-invite', ({ fromUser, roomId }) => {
      playRingSound();
      setIncomingCall({ fromUser, roomId });
    });

    return () => {
      cleanupCallMedia();
      socket.disconnect();
    };
  }, [user, token, cleanupCallMedia, createPeerConnection, sendOffer]);

  // Load messages & clear unread when activeChannelId changes
  useEffect(() => {
    if (!user || !activeChannelId) return;
    socketRef.current?.emit('join-text-channel', { channelId: activeChannelId });
    setUnreadByChannel((prev) => (prev[activeChannelId] ? { ...prev, [activeChannelId]: 0 } : prev));
    apiFetch(`/api/messages/${encodeURIComponent(activeChannelId)}`)
      .then((data) => {
        setMessagesByChannel((prev) => ({
          ...prev,
          [activeChannelId]: data.messages || []
        }));
      })
      .catch(() => {});

    return () => {
      socketRef.current?.emit('leave-text-channel', { channelId: activeChannelId });
    };
  }, [user, activeChannelId]);

  const openDm = async (targetUser) => {
    if (targetUser.id === user.id) return;
    try {
      const data = await apiFetch(`/api/dm/${targetUser.id}`);
      setActiveDmUser(data.targetUser);
      setActiveChannelId(data.channelId);
      setUnreadByChannel((prev) => ({ ...prev, [data.channelId]: 0 }));
      setMessagesByChannel((prev) => ({
        ...prev,
        [data.channelId]: data.messages || []
      }));
      setViewMode('chat');
    } catch (err) {
      showError(err.message);
    }
  };

  const joinVoiceRoom = async (roomId) => {
    if (activeVoiceRoomId === roomId) {
      setViewMode('call');
      return;
    }

    cleanupCallMedia();
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });
    } catch {
      stream = new MediaStream();
      showError('Không tìm thấy Mic — bạn đang vào ở chế độ chỉ nghe.');
    }

    const hasMic = stream.getAudioTracks().length > 0;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = micOn;
    });

    localStreamRef.current = stream;
    setLocalStream(stream);
    setActiveVoiceRoomId(roomId);
    setViewMode('call');
    setCamOn(false);
    setScreenOn(false);
    setHandRaised(false);
    playJoinSound();

    socketRef.current?.emit('join-voice-room', {
      roomId,
      micOn: hasMic ? micOn : false,
      camOn: false,
      deafened
    });
  };

  const leaveVoiceRoom = () => {
    if (activeVoiceRoomId) playLeaveSound();
    socketRef.current?.emit('leave-voice-room');
    cleanupCallMedia();
    setActiveVoiceRoomId(null);
    setViewMode('chat');
  };

  const toggleMic = useCallback(() => {
    setMicOn((prev) => {
      const next = !prev;
      playMuteSound(!next);
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = next;
        });
      }
      if (activeVoiceRoomRef.current) {
        socketRef.current?.emit('voice-state-update', {
          roomId: activeVoiceRoomRef.current,
          micOn: next
        });
      }
      return next;
    });
  }, []);

  const toggleDeafen = useCallback(() => {
    setDeafened((prev) => {
      const next = !prev;
      playMuteSound(next);
      if (activeVoiceRoomRef.current) {
        socketRef.current?.emit('voice-state-update', {
          roomId: activeVoiceRoomRef.current,
          deafened: next
        });
      }
      return next;
    });
  }, []);

  // Discord-like keyboard shortcuts (Ctrl+M = Mic, Ctrl+D = Deafen)
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMic();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleDeafen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, toggleMic, toggleDeafen]);

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    if (next) playReactionSound('✋');
    if (activeVoiceRoomId) {
      socketRef.current?.emit('voice-state-update', {
        roomId: activeVoiceRoomId,
        handRaised: next
      });
    }
  };

  const renegotiateIfNeeded = async (pc) => {
    if (remoteSocketIdRef.current && activeVoiceRoomRef.current) {
      await sendOffer(pc, remoteSocketIdRef.current, activeVoiceRoomRef.current);
    }
  };

  const replaceOrAddVideoTrack = async (newTrack, bitrateCap = 1_200_000) => {
    const pc = pcRef.current;
    if (!pc) return;

    let sender = videoSenderRef.current;
    if (!sender) {
      const videoTransceiver = pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video');
      sender = videoTransceiver?.sender || pc.getSenders().find((s) => s.track?.kind === 'video');
      videoSenderRef.current = sender || null;
    }

    if (sender) {
      await sender.replaceTrack(newTrack);
      if (newTrack) await applyVideoBitrateCap(sender, bitrateCap);
    } else if (newTrack && localStreamRef.current) {
      videoSenderRef.current = pc.addTrack(newTrack, localStreamRef.current);
      await applyVideoBitrateCap(videoSenderRef.current, bitrateCap);
      await renegotiateIfNeeded(pc);
    }
  };

  const switchAudioDevice = async (deviceId) => {
    if (!activeVoiceRoomId) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      const newTrack = newStream.getAudioTracks()[0];
      newTrack.enabled = micOn;

      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.stop();
          localStreamRef.current.removeTrack(t);
        });
        localStreamRef.current.addTrack(newTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }

      if (audioSenderRef.current) {
        await audioSenderRef.current.replaceTrack(newTrack);
      } else if (pcRef.current && localStreamRef.current) {
        audioSenderRef.current = pcRef.current.addTrack(newTrack, localStreamRef.current);
        await renegotiateIfNeeded(pcRef.current);
      }
    } catch {
      showError('Không thể chuyển Microphone.');
    }
  };

  const switchVideoDevice = async (deviceId) => {
    if (!activeVoiceRoomId || !camOn) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 }
        }
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current.removeTrack(t);
        });
        localStreamRef.current.addTrack(newTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
      await replaceOrAddVideoTrack(newTrack, 1_200_000);
    } catch {
      showError('Không thể chuyển Camera.');
    }
  };

  const toggleCam = async () => {
    if (!activeVoiceRoomId) return;
    if (!camOn) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
        });
        const camTrack = camStream.getVideoTracks()[0];
        if ('contentHint' in camTrack) camTrack.contentHint = 'motion';

        if (screenOn && screenStreamRef.current) {
          await stopScreenShare(false);
        }

        if (localStreamRef.current) {
          localStreamRef.current.getVideoTracks().forEach((t) => {
            t.stop();
            localStreamRef.current.removeTrack(t);
          });
          localStreamRef.current.addTrack(camTrack);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }

        await replaceOrAddVideoTrack(camTrack, 1_200_000);
        setCamOn(true);
        socketRef.current?.emit('voice-state-update', {
          roomId: activeVoiceRoomId,
          camOn: true,
          screenOn: false
        });
      } catch {
        showError('Không thể bật Camera (kiểm tra quyền trình duyệt hoặc thiết bị).');
      }
    } else {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current.removeTrack(t);
        });
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
      await replaceOrAddVideoTrack(null);
      setCamOn(false);
      socketRef.current?.emit('voice-state-update', {
        roomId: activeVoiceRoomId,
        camOn: false
      });
    }
  };

  const stopScreenShare = async (emitUpdate = true) => {
    if (screenAudioSenderRef.current && pcRef.current) {
      try {
        pcRef.current.removeTrack(screenAudioSenderRef.current);
        screenAudioSenderRef.current = null;
        await renegotiateIfNeeded(pcRef.current);
      } catch {
        // ignore
      }
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        localStreamRef.current.removeTrack(t);
      });
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    }
    await replaceOrAddVideoTrack(null);
    setScreenOn(false);
    if (emitUpdate && activeVoiceRoomRef.current) {
      socketRef.current?.emit('voice-state-update', {
        roomId: activeVoiceRoomRef.current,
        screenOn: false
      });
    }
  };

  const toggleScreen = async () => {
    if (!activeVoiceRoomId) return;
    if (!screenOn) {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30, max: 60 } },
          audio: true
        });
        const screenTrack = displayStream.getVideoTracks()[0];
        if ('contentHint' in screenTrack) screenTrack.contentHint = 'detail';
        const screenAudioTrack = displayStream.getAudioTracks()[0];
        screenStreamRef.current = displayStream;

        if (camOn && localStreamRef.current) {
          localStreamRef.current.getVideoTracks().forEach((t) => {
            t.stop();
            localStreamRef.current.removeTrack(t);
          });
          setCamOn(false);
        }

        if (localStreamRef.current) {
          localStreamRef.current.addTrack(screenTrack);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }

        await replaceOrAddVideoTrack(screenTrack, 2_500_000);

        if (screenAudioTrack && pcRef.current) {
          screenAudioSenderRef.current = pcRef.current.addTrack(screenAudioTrack, displayStream);
          await renegotiateIfNeeded(pcRef.current);
        }

        setScreenOn(true);

        screenTrack.onended = () => {
          stopScreenShare(true);
        };

        socketRef.current?.emit('voice-state-update', {
          roomId: activeVoiceRoomId,
          screenOn: true,
          camOn: false
        });
      } catch {
        // User cancelled screen picker
      }
    } else {
      await stopScreenShare(true);
    }
  };

  const handleStartDmCall = () => {
    if (!activeDmUser) return;
    const dmRoomId = `call-${[user.id, activeDmUser.id].sort().join('-')}`;
    socketRef.current?.emit('dm-call-invite', {
      targetUserId: activeDmUser.id,
      roomId: dmRoomId
    });
    joinVoiceRoom(dmRoomId);
  };

  const handleLogout = () => {
    leaveVoiceRoom();
    localStorage.removeItem('minicord_token');
    setToken(null);
    setUser(null);
  };

  const getDmId = (otherUserId) => `dm:${[user.id, otherUserId].sort().join(':')}`;

  const textChannels = useMemo(() => channels.filter((c) => c.type === 'text'), [channels]);
  const voiceChannels = useMemo(() => channels.filter((c) => c.type === 'voice'), [channels]);
  const activeChannelObj = useMemo(
    () => channels.find((c) => c.id === activeChannelId),
    [channels, activeChannelId]
  );

  const activeVoiceRoomName = useMemo(() => {
    if (!activeVoiceRoomId) return '';
    const found = voiceChannels.find((c) => c.id === activeVoiceRoomId);
    return found ? found.name : 'Cuộc gọi riêng 1-1';
  }, [activeVoiceRoomId, voiceChannels]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-discord-rail flex flex-col items-center justify-center text-discord-muted gap-2">
        <div className="w-10 h-10 rounded-xl bg-discord-blurple flex items-center justify-center animate-pulse">
          <Headphones className="w-5 h-5 text-white" />
        </div>
        <span className="text-sm">Đang kết nối MiniCord...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthSuccess={(u, tk) => {
          setUser(u);
          setToken(tk);
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-discord-main text-discord-text select-none">
      {/* Reconnecting Banner */}
      {!socketConnected && (
        <div className="h-8 bg-discord-yellow text-black text-xs font-semibold flex items-center justify-center gap-2 shrink-0 z-50">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Mất kết nối tới server — đang tự động kết nối lại...</span>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Modals */}
        {showProfileModal && (
          <ProfileModal
            user={user}
            onClose={() => setShowProfileModal(false)}
            onUpdated={(updatedUser) => setUser(updatedUser)}
          />
        )}

        {createChannelType && (
          <CreateChannelModal
            defaultType={createChannelType}
            onClose={() => setCreateChannelType(null)}
            onCreated={(ch) => {
              setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [...prev, ch]));
              if (ch.type === 'text') {
                setActiveDmUser(null);
                setActiveChannelId(ch.id);
                setViewMode('chat');
              }
            }}
          />
        )}

        {/* Toast Error */}
        {toastError && (
          <div className="fixed top-4 right-4 z-50 bg-discord-red text-white px-4 py-2.5 rounded-xl shadow-2xl text-sm font-medium flex items-center gap-2">
            <span>{toastError}</span>
            <button onClick={() => setToastError('')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Incoming Call Modal/Toast */}
        {incomingCall && (
          <div className="fixed bottom-5 right-5 z-50 bg-discord-panel border border-discord-green/50 rounded-2xl p-4 shadow-2xl w-72">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-discord-green/20 text-discord-green flex items-center justify-center animate-pulse">
                <PhoneIncoming className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {incomingCall.fromUser.displayName}
                </p>
                <p className="text-xs text-discord-muted">Đang mời bạn vào cuộc gọi...</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  joinVoiceRoom(incomingCall.roomId);
                  setIncomingCall(null);
                }}
                className="flex-1 py-1.5 rounded-lg bg-discord-green hover:bg-emerald-600 text-white text-xs font-semibold"
              >
                Nghe máy
              </button>
              <button
                onClick={() => setIncomingCall(null)}
                className="flex-1 py-1.5 rounded-lg bg-discord-active hover:bg-white/15 text-white text-xs font-semibold"
              >
                Bỏ qua
              </button>
            </div>
          </div>
        )}

        {/* 1. Server Rail (70px) */}
        <div className="w-[70px] bg-discord-rail flex flex-col items-center py-3 gap-2.5 shrink-0 border-r border-black/20">
          <button
            onClick={() => setViewMode('chat')}
            className="w-12 h-12 rounded-2xl bg-discord-blurple text-white flex items-center justify-center shadow-md hover:rounded-xl transition-all"
            title="MiniCord Home"
          >
            <Headphones className="w-6 h-6" />
          </button>

          <div className="w-8 h-[2px] bg-white/10 rounded-full my-0.5" />

          {activeVoiceRoomId && (
            <button
              onClick={() => setViewMode(viewMode === 'call' ? 'chat' : 'call')}
              className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${
                viewMode === 'call'
                  ? 'bg-discord-green text-white rounded-xl'
                  : 'bg-discord-active text-discord-green hover:bg-discord-green hover:text-white'
              }`}
              title={viewMode === 'call' ? 'Xem khung Chat' : 'Quay lại màn hình Call'}
            >
              <PhoneCall className="w-5 h-5" />
            </button>
          )}

          <button
            onClick={() => setShowSidebar((v) => !v)}
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all mt-auto ${
              showSidebar
                ? 'bg-discord-active/70 text-discord-text hover:bg-discord-active'
                : 'bg-discord-blurple/25 text-white hover:bg-discord-blurple'
            }`}
            title={showSidebar ? 'Thu gọn danh sách kênh' : 'Mở danh sách kênh'}
          >
            <PanelLeft className="w-5 h-5" />
          </button>
        </div>

        {/* 2. Channels & DM Sidebar */}
        {showSidebar && (
          <div className="w-56 sm:w-60 bg-discord-sidebar flex flex-col shrink-0 border-r border-black/20">
            <div className="h-12 px-4 border-b border-black/25 flex items-center justify-between shrink-0">
              <span className="font-bold text-white tracking-tight">MiniCord Server</span>
              <button
                onClick={() => setShowMembers((v) => !v)}
                className="text-discord-muted hover:text-white"
                title="Ẩn/hiện danh sách thành viên"
              >
                <Users className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
              {/* Text Channels */}
              <div>
                <div className="px-2 flex items-center justify-between mb-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-discord-muted">
                    Kênh Chat
                  </p>
                  <button
                    onClick={() => setCreateChannelType('text')}
                    title="Tạo kênh chat"
                    className="text-discord-muted hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-0.5">
                  {textChannels.map((ch) => {
                    const active = viewMode === 'chat' && activeChannelId === ch.id;
                    const unread = unreadByChannel[ch.id] || 0;
                    return (
                      <button
                        key={ch.id}
                        onClick={() => {
                          setActiveDmUser(null);
                          setActiveChannelId(ch.id);
                          setViewMode('chat');
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-sm transition ${
                          active
                            ? 'bg-discord-active text-white font-medium'
                            : unread > 0
                            ? 'text-white font-semibold hover:bg-discord-hover'
                            : 'text-discord-muted hover:bg-discord-hover hover:text-discord-text'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Hash className="w-4 h-4 shrink-0" />
                          <span className="truncate">{ch.name}</span>
                        </div>
                        {unread > 0 && !active && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-discord-red text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                            {unread > 9 ? '9+' : unread}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Voice Channels */}
              <div>
                <div className="px-2 flex items-center justify-between mb-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-discord-muted">
                    Phòng Call (1–2 người)
                  </p>
                  <button
                    onClick={() => setCreateChannelType('voice')}
                    title="Tạo phòng call"
                    className="text-discord-muted hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {voiceChannels.map((vc) => {
                    const members = voiceRooms[vc.id] || [];
                    const isJoined = activeVoiceRoomId === vc.id;
                    return (
                      <div key={vc.id}>
                        <button
                          onClick={() => joinVoiceRoom(vc.id)}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-sm transition ${
                            isJoined
                              ? 'bg-discord-active text-white font-medium'
                              : 'text-discord-muted hover:bg-discord-hover hover:text-discord-text'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Volume2 className="w-4 h-4 shrink-0 text-discord-green" />
                            <span className="truncate">{vc.name}</span>
                          </div>
                          <span className="text-[11px] text-discord-muted">{members.length}/2</span>
                        </button>

                        {members.length > 0 && (
                          <div className="pl-7 pr-2 py-1 space-y-1">
                            {members.map((m) => (
                              <div key={m.socketId} className="flex items-center gap-2 text-xs text-discord-text">
                                <span
                                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                                  style={{ backgroundColor: m.avatarColor || '#5865F2' }}
                                >
                                  {(m.displayName || m.username)[0].toUpperCase()}
                                </span>
                                <span className="truncate flex-1">{m.displayName}</span>
                                {m.screenOn && (
                                  <span className="text-[9px] px-1 rounded bg-discord-red text-white font-bold">
                                    LIVE
                                  </span>
                                )}
                                {!m.micOn && <MicOff className="w-3 h-3 text-discord-red shrink-0" />}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Direct Messages */}
              <div>
                <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-discord-muted mb-1">
                  Tin nhắn riêng (DM)
                </p>
                <div className="space-y-0.5">
                  {users
                    .filter((u) => u.id !== user.id)
                    .map((u) => {
                      const isOnline = onlineUserIds.includes(u.id);
                      const isActive = activeDmUser?.id === u.id && viewMode === 'chat';
                      const dmUnread = unreadByChannel[getDmId(u.id)] || 0;
                      return (
                        <button
                          key={u.id}
                          onClick={() => openDm(u)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-sm transition ${
                            isActive
                              ? 'bg-discord-active text-white font-medium'
                              : dmUnread > 0
                              ? 'text-white font-semibold hover:bg-discord-hover'
                              : 'text-discord-muted hover:bg-discord-hover hover:text-discord-text'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              <div
                                className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
                                style={{ backgroundColor: u.avatarColor || '#5865F2' }}
                              >
                                {(u.displayName || u.username)[0].toUpperCase()}
                              </div>
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-discord-sidebar ${
                                  isOnline ? 'bg-discord-green' : 'bg-gray-500'
                                }`}
                              />
                            </div>
                            <span className="truncate">{u.displayName || u.username}</span>
                          </div>
                          {dmUnread > 0 && !isActive && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-discord-red text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {dmUnread > 9 ? '9+' : dmUnread}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  {users.filter((u) => u.id !== user.id).length === 0 && (
                    <p className="px-2 text-xs text-discord-muted/70">
                      Gửi link web cho bạn bè tạo nick để nhắn riêng & gọi 1-1!
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Active Voice Mini Banner */}
            {activeVoiceRoomId && (
              <div className="px-3 py-2 bg-[#1e1f22] border-t border-white/5 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-discord-green truncate">
                    Đã kết nối Voice {pingMs !== null ? `• ${pingMs}ms` : ''}
                  </p>
                  <button
                    onClick={() => setViewMode('call')}
                    className="text-[11px] text-discord-muted hover:underline truncate block"
                  >
                    {activeVoiceRoomName}
                  </button>
                </div>
                <button
                  onClick={leaveVoiceRoom}
                  className="text-xs px-2 py-1 rounded bg-discord-red/20 text-red-300 hover:bg-discord-red hover:text-white transition"
                >
                  Ngắt
                </button>
              </div>
            )}

            {/* User Profile Panel */}
            <div className="h-14 px-2 bg-discord-panel flex items-center justify-between shrink-0 border-t border-black/25">
              <button
                onClick={() => setShowProfileModal(true)}
                className="flex items-center gap-2 min-w-0 hover:bg-discord-hover px-1 py-1 rounded-md transition text-left"
                title="Sửa hồ sơ"
              >
                <div className="relative shrink-0">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white"
                    style={{ backgroundColor: user.avatarColor || '#5865F2' }}
                  >
                    {(user.displayName || user.username)[0].toUpperCase()}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-discord-green border-2 border-discord-panel" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{user.displayName}</p>
                  <p className="text-[10px] text-discord-muted truncate">
                    {user.statusText || `@${user.username}`}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={toggleMic}
                  title={micOn ? 'Tắt Mic (Ctrl+M)' : 'Bật Mic (Ctrl+M)'}
                  className={`p-1.5 rounded hover:bg-discord-active ${
                    micOn ? 'text-discord-text' : 'text-discord-red'
                  }`}
                >
                  {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>
                <button
                  onClick={toggleDeafen}
                  title={deafened ? 'Bật nghe (Ctrl+D)' : 'Tắt tiếng (Ctrl+D)'}
                  className={`p-1.5 rounded hover:bg-discord-active ${
                    !deafened ? 'text-discord-text' : 'text-discord-red'
                  }`}
                >
                  {deafened ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setShowProfileModal(true)}
                  title="Cài đặt tài khoản"
                  className="p-1.5 rounded hover:bg-discord-active text-discord-muted hover:text-white"
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  onClick={handleLogout}
                  title="Đăng xuất"
                  className="p-1.5 rounded hover:bg-discord-active text-discord-muted hover:text-discord-red"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. Main Stage */}
        <div className="flex-1 min-w-0 flex flex-col">
          {viewMode === 'call' && activeVoiceRoomId ? (
            <CallStage
              roomName={activeVoiceRoomName}
              roomId={activeVoiceRoomId}
              socket={socketRef.current}
              currentUser={user}
              remotePeer={remotePeer}
              localStream={localStream}
              remoteStream={remoteStream}
              micOn={micOn}
              camOn={camOn}
              screenOn={screenOn}
              deafened={deafened}
              handRaised={handRaised}
              pingMs={pingMs}
              connectionState={connectionState}
              onToggleMic={toggleMic}
              onToggleCam={toggleCam}
              onToggleScreen={toggleScreen}
              onToggleDeafen={toggleDeafen}
              onToggleHand={toggleHand}
              onLeaveCall={leaveVoiceRoom}
              onSwitchAudioDevice={switchAudioDevice}
              onSwitchVideoDevice={switchVideoDevice}
              reactions={reactions}
              onSendReaction={(emoji) =>
                socketRef.current?.emit('call-reaction', {
                  roomId: activeVoiceRoomId,
                  emoji
                })
              }
              messages={messagesByChannel[activeVoiceRoomId] || []}
              unreadCount={unreadByChannel[activeVoiceRoomId] || 0}
              onClearUnread={() =>
                setUnreadByChannel((prev) =>
                  prev[activeVoiceRoomId] ? { ...prev, [activeVoiceRoomId]: 0 } : prev
                )
              }
              typingUsers={typingByChannel[activeVoiceRoomId] || []}
              onSendMessage={(content, imageData) =>
                socketRef.current?.emit('send-message', {
                  channelId: activeVoiceRoomId,
                  content,
                  imageData
                })
              }
              onDeleteMessage={(messageId) =>
                socketRef.current?.emit('delete-message', {
                  channelId: activeVoiceRoomId,
                  messageId
                })
              }
              onToggleReaction={(messageId, emoji) =>
                socketRef.current?.emit('toggle-message-reaction', {
                  channelId: activeVoiceRoomId,
                  messageId,
                  emoji
                })
              }
              onTyping={(isTyping) =>
                socketRef.current?.emit('typing', {
                  channelId: activeVoiceRoomId,
                  isTyping
                })
              }
            />
          ) : (
            <ChatPanel
              channelTitle={
                activeDmUser
                  ? activeDmUser.displayName || activeDmUser.username
                  : activeChannelObj?.name || 'general'
              }
              channelSubtitle={activeDmUser ? `@${activeDmUser.username}` : activeChannelObj?.topic}
              isDm={Boolean(activeDmUser)}
              messages={messagesByChannel[activeChannelId] || []}
              currentUser={user}
              typingUsers={typingByChannel[activeChannelId] || []}
              onSendMessage={(content, imageData) =>
                socketRef.current?.emit('send-message', {
                  channelId: activeChannelId,
                  content,
                  imageData
                })
              }
              onDeleteMessage={(messageId) =>
                socketRef.current?.emit('delete-message', {
                  channelId: activeChannelId,
                  messageId
                })
              }
              onToggleReaction={(messageId, emoji) =>
                socketRef.current?.emit('toggle-message-reaction', {
                  channelId: activeChannelId,
                  messageId,
                  emoji
                })
              }
              onTyping={(isTyping) =>
                socketRef.current?.emit('typing', {
                  channelId: activeChannelId,
                  isTyping
                })
              }
              onStartDmCall={activeDmUser ? handleStartDmCall : null}
            />
          )}
        </div>

        {/* 4. Right Member List */}
        {showMembers && viewMode === 'chat' && (
          <div className="fixed lg:static right-0 top-12 lg:top-0 bottom-0 z-30 flex w-56 bg-discord-sidebar border-l border-black/20 flex-col shrink-0 p-3 overflow-y-auto shadow-2xl lg:shadow-none">
            <div className="flex items-center justify-between mb-2 px-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-discord-muted">
                Thành viên — {users.length}
              </p>
              <button
                onClick={() => setShowMembers(false)}
                className="lg:hidden text-discord-muted hover:text-white"
                title="Đóng danh sách thành viên"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              {users.map((u) => {
                const isOnline = onlineUserIds.includes(u.id);
                const isMe = u.id === user.id;
                return (
                  <button
                    key={u.id}
                    onClick={() => !isMe && openDm(u)}
                    disabled={isMe}
                    className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-left transition ${
                      isMe ? 'opacity-90 cursor-default' : 'hover:bg-discord-hover'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
                        style={{ backgroundColor: u.avatarColor || '#5865F2' }}
                      >
                        {(u.displayName || u.username)[0].toUpperCase()}
                      </div>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-discord-sidebar ${
                          isOnline ? 'bg-discord-green' : 'bg-gray-500'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-white truncate font-medium">
                        {u.displayName || u.username} {isMe ? '(Bạn)' : ''}
                      </p>
                      <p className="text-[10px] text-discord-muted truncate">
                        {u.statusText || (isOnline ? 'Trực tuyến' : 'Ngoại tuyến')}
                      </p>
                    </div>
                    {!isMe && <MessageCircle className="w-3.5 h-3.5 text-discord-muted shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
