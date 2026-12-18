import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  MessageSquare,
  PenTool,
  Smile,
  Volume2,
  VolumeX,
  Users,
  Hand,
  Maximize2,
  Signal,
  SlidersHorizontal,
  Link2,
  Check
} from 'lucide-react';
import WhiteboardOverlay from './WhiteboardOverlay';
import ChatPanel from './ChatPanel';
import { useSpeaking } from '../hooks/useSpeaking';

const REACTIONS = ['❤️', '😂', '🔥', '👏', '🎉', '😮'];

function formatDuration(totalSec) {
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function VideoTile({
  stream,
  user,
  isLocal,
  micOn,
  camOn,
  screenOn,
  handRaised,
  deafened,
  remoteVolume,
  isSpotlight
}) {
  const tileRef = useRef(null);
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const isSpeaking = useSpeaking(stream, micOn);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream || null;
    }
    if (!isLocal && audioRef.current) {
      audioRef.current.srcObject = stream || null;
    }
  }, [stream, isLocal, camOn, screenOn]);

  useEffect(() => {
    if (!isLocal && audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, remoteVolume));
    }
  }, [isLocal, remoteVolume]);

  const showVideo = Boolean(stream && (camOn || screenOn) && stream.getVideoTracks().length > 0);
  const initials = (user?.displayName || user?.username || '?')[0].toUpperCase();

  const handleFullscreen = () => {
    const el = tileRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      ref={tileRef}
      className={`group relative rounded-2xl overflow-hidden bg-[#1e1f22] flex items-center justify-center shadow-lg transition-all duration-150 ${
        isSpeaking
          ? 'ring-[3px] ring-discord-green border border-discord-green/60'
          : 'border border-white/10'
      } ${isSpotlight ? 'w-full h-full min-h-[320px]' : 'w-full h-full min-h-[220px]'}`}
    >
      {/* Dedicated audio output for remote peer so audio-only calls never mute */}
      {!isLocal && <audio ref={audioRef} autoPlay playsInline muted={deafened} />}

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={true}
        className={`w-full h-full ${screenOn ? 'object-contain bg-black' : 'object-cover'} ${
          showVideo ? 'block' : 'hidden'
        } ${isLocal && !screenOn ? '-scale-x-100' : ''}`}
      />

      {!showVideo && (
        <div className="flex flex-col items-center justify-center gap-3 p-4">
          <div
            className={`w-24 h-24 rounded-full flex items-center justify-center text-3xl font-bold text-white shadow-xl transition-all duration-150 ${
              isSpeaking ? 'ring-4 ring-discord-green scale-105' : 'ring-4 ring-white/5'
            }`}
            style={{ backgroundColor: user?.avatarColor || '#5865F2' }}
          >
            {initials}
          </div>
          <span className="text-xs text-discord-muted">
            {camOn ? 'Đang kết nối camera...' : micOn ? 'Đang kết nối giọng nói' : 'Mic đang tắt'}
          </span>
        </div>
      )}

      {/* Top-right badges */}
      <div className="absolute top-3 right-3 flex items-center gap-2">
        {handRaised && (
          <div className="px-2.5 py-1 rounded-full bg-discord-yellow text-black text-xs font-bold flex items-center gap-1 shadow-lg animate-bounce">
            <span>✋</span>
            <span>Giơ tay</span>
          </div>
        )}
        {showVideo && (
          <button
            onClick={handleFullscreen}
            title="Phóng to toàn màn hình"
            className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg bg-black/65 hover:bg-black/90 text-white border border-white/10 transition"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Nameplate */}
      <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10">
        {!micOn ? (
          <MicOff className="w-3.5 h-3.5 text-discord-red" />
        ) : (
          <Mic
            className={`w-3.5 h-3.5 ${
              isSpeaking ? 'text-discord-green animate-pulse' : 'text-discord-text'
            }`}
          />
        )}
        <span className="text-xs font-semibold text-white">
          {user?.displayName || user?.username} {isLocal ? '(Bạn)' : ''}
        </span>
        {screenOn && (
          <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-discord-blurple text-white">
            Live Screen
          </span>
        )}
      </div>
    </div>
  );
}

export default function CallStage({
  roomName,
  roomId,
  socket,
  currentUser,
  remotePeer,
  localStream,
  remoteStream,
  micOn,
  camOn,
  screenOn,
  deafened,
  handRaised,
  pingMs,
  connectionState,
  onToggleMic,
  onToggleCam,
  onToggleScreen,
  onToggleDeafen,
  onToggleHand,
  onLeaveCall,
  onSwitchAudioDevice,
  onSwitchVideoDevice,
  reactions,
  onSendReaction,
  messages,
  unreadCount = 0,
  onClearUnread,
  typingUsers,
  onSendMessage,
  onDeleteMessage,
  onToggleReaction,
  onTyping
}) {
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showChatDrawer, setShowChatDrawer] = useState(false);
  const [showReactionsBar, setShowReactionsBar] = useState(false);
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);
  const [remoteVolume, setRemoteVolume] = useState(1);
  const [audioDevices, setAudioDevices] = useState([]);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Call duration timer
  useEffect(() => {
    setElapsedSec(0);
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [roomId]);

  useEffect(() => {
    if (showChatDrawer && onClearUnread) {
      onClearUnread();
    }
  }, [showChatDrawer, messages.length, onClearUnread]);

  const loadDevices = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
      setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // ignore
    }
  };

  const handleToggleDeviceMenu = () => {
    const next = !showDeviceMenu;
    setShowDeviceMenu(next);
    setShowReactionsBar(false);
    if (next) loadDevices();
  };

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(window.location.origin).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const someoneSharing = screenOn || remotePeer?.screenOn;

  const signalColor =
    connectionState === 'failed' || connectionState === 'disconnected'
      ? 'text-discord-red'
      : pingMs === null
      ? 'text-discord-muted'
      : pingMs < 80
      ? 'text-discord-green'
      : pingMs < 180
      ? 'text-discord-yellow'
      : 'text-discord-red';

  return (
    <div className="flex-1 flex h-full bg-[#111214] relative overflow-hidden">
      {/* Main Call Area */}
      <div className="flex-1 flex flex-col relative min-w-0">
        {/* Top bar */}
        <div className="h-12 px-4 border-b border-white/5 flex items-center justify-between bg-[#18191c]/90 shrink-0 z-10 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-discord-green animate-pulse shrink-0" />
            <span className="font-semibold text-white text-sm truncate">{roomName}</span>
            <span className="text-xs text-discord-muted px-2 py-0.5 rounded bg-white/5 flex items-center gap-1 shrink-0">
              <Users className="w-3.5 h-3.5" />
              {remotePeer ? '2/2' : '1/2'}
            </span>
            <span className="text-xs font-mono text-discord-muted hidden sm:inline">
              {formatDuration(elapsedSec)}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs shrink-0">
            <button
              onClick={handleCopyInvite}
              title="Copy link mời bạn bè"
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 text-discord-text transition"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-discord-green" />
                  <span className="text-discord-green hidden sm:inline">Đã copy</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copy link</span>
                </>
              )}
            </button>

            <span className={`flex items-center gap-1 font-medium ${signalColor}`}>
              <Signal className="w-3.5 h-3.5" />
              {remotePeer
                ? connectionState === 'disconnected' || connectionState === 'failed'
                  ? 'Đang nối lại...'
                  : pingMs !== null
                  ? `${pingMs} ms`
                  : connectionState === 'connected'
                  ? 'P2P'
                  : 'Đang kết nối...'
                : 'Sẵn sàng P2P'}
            </span>
          </div>
        </div>

        {/* Video Grid */}
        <div className="flex-1 p-4 relative overflow-hidden flex items-center justify-center">
          <div
            className={`w-full h-full grid gap-4 ${
              remotePeer
                ? someoneSharing
                  ? 'grid-cols-1 lg:grid-cols-4'
                  : 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 max-w-2xl mx-auto'
            }`}
          >
            {remotePeer ? (
              <>
                <div className={remotePeer.screenOn ? 'lg:col-span-3 h-full' : 'h-full'}>
                  <VideoTile
                    stream={remoteStream}
                    user={remotePeer}
                    isLocal={false}
                    micOn={remotePeer.micOn}
                    camOn={remotePeer.camOn}
                    screenOn={remotePeer.screenOn}
                    handRaised={remotePeer.handRaised}
                    deafened={deafened}
                    remoteVolume={remoteVolume}
                    isSpotlight={remotePeer.screenOn}
                  />
                </div>
                <div className={screenOn ? 'lg:col-span-3 h-full' : 'h-full'}>
                  <VideoTile
                    stream={localStream}
                    user={currentUser}
                    isLocal={true}
                    micOn={micOn}
                    camOn={camOn}
                    screenOn={screenOn}
                    handRaised={handRaised}
                    deafened={true}
                    remoteVolume={1}
                    isSpotlight={screenOn}
                  />
                </div>
              </>
            ) : (
              <VideoTile
                stream={localStream}
                user={currentUser}
                isLocal={true}
                micOn={micOn}
                camOn={camOn}
                screenOn={screenOn}
                handRaised={handRaised}
                deafened={true}
                remoteVolume={1}
                isSpotlight={false}
              />
            )}
          </div>

          {/* Floating Reactions */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-30">
            {reactions.map((r, i) => (
              <div
                key={r.id}
                className="absolute bottom-20 animate-float-up flex flex-col items-center"
                style={{ left: `${22 + ((i * 17) % 56)}%` }}
              >
                <span className="text-4xl drop-shadow-lg">{r.emoji}</span>
                <span className="text-[10px] bg-black/70 text-white px-2 py-0.5 rounded-full mt-0.5">
                  {r.displayName}
                </span>
              </div>
            ))}
          </div>

          {/* Whiteboard Overlay */}
          {showWhiteboard && (
            <WhiteboardOverlay
              socket={socket}
              roomId={roomId}
              onClose={() => setShowWhiteboard(false)}
            />
          )}
        </div>

        {/* Bottom Control Bar (Discord style) */}
        <div className="min-h-[76px] py-2.5 px-3 flex items-center justify-center relative z-20 shrink-0">
          {/* Reactions Popover */}
          {showReactionsBar && (
            <div className="absolute -top-12 bg-discord-panel border border-white/10 rounded-full px-3 py-1.5 flex items-center gap-2 shadow-2xl">
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => {
                    onSendReaction(emoji);
                    setShowReactionsBar(false);
                  }}
                  className="text-xl hover:scale-125 transition-transform px-1"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* Device & Volume Popover */}
          {showDeviceMenu && (
            <div className="absolute bottom-20 bg-discord-panel border border-white/10 rounded-2xl p-4 w-72 max-w-[90vw] shadow-2xl space-y-3 z-30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-discord-muted">
                  Thiết bị & Âm lượng
                </span>
                <button
                  onClick={() => setShowDeviceMenu(false)}
                  className="text-xs text-discord-muted hover:text-white"
                >
                  Đóng
                </button>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-discord-text">Âm lượng đối phương</span>
                  <span className="text-white font-mono">{Math.round(remoteVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={remoteVolume}
                  onChange={(e) => setRemoteVolume(parseFloat(e.target.value))}
                  className="w-full accent-discord-blurple cursor-pointer"
                />
              </div>

              {audioDevices.length > 0 && (
                <div>
                  <label className="block text-xs text-discord-muted mb-1">Microphone</label>
                  <select
                    value={selectedAudioId}
                    onChange={(e) => {
                      setSelectedAudioId(e.target.value);
                      onSwitchAudioDevice?.(e.target.value);
                    }}
                    className="w-full bg-discord-rail text-white text-xs rounded-lg px-2 py-1.5 border border-white/10 focus:outline-none"
                  >
                    <option value="">Mặc định hệ thống</option>
                    {audioDevices.map((d, idx) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Mic ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {videoDevices.length > 0 && (
                <div>
                  <label className="block text-xs text-discord-muted mb-1">Camera</label>
                  <select
                    value={selectedVideoId}
                    onChange={(e) => {
                      setSelectedVideoId(e.target.value);
                      onSwitchVideoDevice?.(e.target.value);
                    }}
                    className="w-full bg-discord-rail text-white text-xs rounded-lg px-2 py-1.5 border border-white/10 focus:outline-none"
                  >
                    <option value="">Mặc định hệ thống</option>
                    {videoDevices.map((d, idx) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 bg-[#1e1f22] px-2.5 sm:px-3.5 py-2 rounded-2xl border border-white/10 shadow-2xl flex-wrap justify-center max-w-full">
            <button
              onClick={onToggleMic}
              title={micOn ? 'Tắt Mic (Ctrl+M)' : 'Bật Mic (Ctrl+M)'}
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                micOn
                  ? 'bg-discord-active hover:bg-white/15 text-white'
                  : 'bg-discord-red text-white hover:bg-red-600'
              }`}
            >
              {micOn ? <Mic className="w-4 h-4 sm:w-5 sm:h-5" /> : <MicOff className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            <button
              onClick={onToggleDeafen}
              title={deafened ? 'Bật loa (Ctrl+D)' : 'Tắt tiếng (Ctrl+D)'}
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                !deafened
                  ? 'bg-discord-active hover:bg-white/15 text-white'
                  : 'bg-discord-red text-white hover:bg-red-600'
              }`}
            >
              {deafened ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            <button
              onClick={onToggleCam}
              title={camOn ? 'Tắt Camera' : 'Bật Camera'}
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                camOn
                  ? 'bg-discord-green text-white hover:bg-emerald-600'
                  : 'bg-discord-active hover:bg-white/15 text-white'
              }`}
            >
              {camOn ? <Video className="w-4 h-4 sm:w-5 sm:h-5" /> : <VideoOff className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            <button
              onClick={onToggleScreen}
              title={screenOn ? 'Dừng Share màn hình' : 'Share màn hình (kèm âm thanh)'}
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                screenOn
                  ? 'bg-discord-blurple text-white hover:bg-discord-blurpleHover'
                  : 'bg-discord-active hover:bg-white/15 text-white'
              }`}
            >
              {screenOn ? <MonitorOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <MonitorUp className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            <button
              onClick={handleToggleDeviceMenu}
              title="Chọn Mic/Cam & chỉnh âm lượng"
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                showDeviceMenu
                  ? 'bg-discord-blurple text-white'
                  : 'bg-discord-active hover:bg-white/15 text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <div className="w-px h-6 bg-white/10 mx-0.5 hidden sm:block" />

            <button
              onClick={() => {
                setShowReactionsBar((v) => !v);
                setShowDeviceMenu(false);
              }}
              title="Thả cảm xúc"
              className="p-2.5 sm:p-3 rounded-xl bg-discord-active hover:bg-white/15 text-white transition"
            >
              <Smile className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              onClick={onToggleHand}
              title={handRaised ? 'Hạ tay' : 'Giơ tay'}
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                handRaised
                  ? 'bg-discord-yellow text-black'
                  : 'bg-discord-active hover:bg-white/15 text-white'
              }`}
            >
              <Hand className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              onClick={() => setShowWhiteboard((v) => !v)}
              title="Bảng vẽ chung"
              className={`p-2.5 sm:p-3 rounded-xl transition ${
                showWhiteboard
                  ? 'bg-discord-yellow text-black'
                  : 'bg-discord-active hover:bg-white/15 text-white'
              }`}
            >
              <PenTool className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              onClick={() => setShowChatDrawer((v) => !v)}
              title="Chat trong cuộc gọi"
              className={`relative p-2.5 sm:p-3 rounded-xl transition ${
                showChatDrawer
                  ? 'bg-discord-blurple text-white'
                  : 'bg-discord-active hover:bg-white/15 text-white'
              }`}
            >
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5" />
              {!showChatDrawer && unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-discord-red text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              onClick={onLeaveCall}
              title="Rời cuộc gọi"
              className="p-2.5 sm:p-3 rounded-xl bg-discord-red hover:bg-red-600 text-white transition ml-0.5"
            >
              <PhoneOff className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* In-Call Chat Drawer */}
      {showChatDrawer && (
        <div className="absolute right-0 top-0 bottom-0 z-30 w-80 max-w-[90vw] shadow-2xl xl:static xl:z-auto xl:shadow-none border-l border-white/10 h-full shrink-0 flex flex-col bg-discord-main">
          <div className="h-12 px-4 border-b border-black/25 flex items-center justify-between shrink-0">
            <span className="font-semibold text-white text-sm">Chat phòng gọi</span>
            <button
              onClick={() => setShowChatDrawer(false)}
              className="text-xs px-2 py-1 rounded bg-discord-active text-white hover:bg-white/15"
            >
              Đóng
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <ChatPanel
              channelTitle={roomName}
              isDm={false}
              messages={messages}
              currentUser={currentUser}
              typingUsers={typingUsers}
              onSendMessage={onSendMessage}
              onDeleteMessage={onDeleteMessage}
              onToggleReaction={onToggleReaction}
              onTyping={onTyping}
              compact={true}
            />
          </div>
        </div>
      )}
    </div>
  );
}
