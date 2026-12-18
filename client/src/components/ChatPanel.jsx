import React, { useEffect, useRef, useState } from 'react';
import {
  Hash,
  PhoneCall,
  Send,
  Smile,
  AtSign,
  ImagePlus,
  Trash2,
  X
} from 'lucide-react';
import { compressImageFile } from '../utils/imageCompress';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '🎉', '😮', '😢', '👏'];
const MSG_REACTIONS = ['👍', '❤️', '😂', '🔥'];

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function renderMessageText(text) {
  if (!text) return null;
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noreferrer"
        className="text-sky-400 hover:underline break-all"
      >
        {part}
      </a>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function ChatPanel({
  channelTitle,
  channelSubtitle,
  isDm,
  messages,
  currentUser,
  typingUsers,
  onSendMessage,
  onDeleteMessage,
  onToggleReaction,
  onTyping,
  onStartDmCall,
  compact = false
}) {
  const [text, setText] = useState('');
  const [pendingImage, setPendingImage] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [showEmojis, setShowEmojis] = useState(false);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleChange = (e) => {
    setText(e.target.value);
    if (onTyping) {
      onTyping(true);
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => onTyping(false), 1200);
    }
  };

  const handleFileSelect = async (file) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPendingImage(compressed);
    } catch {
      // ignore non-image
    }
  };

  const handlePaste = async (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        await handleFileSelect(file);
        break;
      }
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed && !pendingImage) return;
    onSendMessage(trimmed, pendingImage);
    setText('');
    setPendingImage(null);
    setShowEmojis(false);
    if (onTyping) onTyping(false);
  };

  return (
    <div className="flex flex-col h-full bg-discord-main relative">
      {/* Lightbox Image Preview */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-black/60 text-white hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Ảnh phóng to"
            className="max-w-[92vw] max-h-[88vh] rounded-xl shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Header */}
      {!compact && (
        <div className="h-12 px-4 border-b border-black/25 flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            {isDm ? (
              <AtSign className="w-5 h-5 text-discord-muted shrink-0" />
            ) : (
              <Hash className="w-5 h-5 text-discord-muted shrink-0" />
            )}
            <span className="font-semibold text-white truncate">{channelTitle}</span>
            {channelSubtitle && (
              <span className="hidden sm:inline text-xs text-discord-muted border-l border-white/10 pl-2 truncate">
                {channelSubtitle}
              </span>
            )}
          </div>

          {isDm && onStartDmCall && (
            <button
              onClick={onStartDmCall}
              title="Gọi Video / Voice trực tiếp"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-discord-green hover:bg-emerald-600 text-white text-xs font-semibold transition shrink-0"
            >
              <PhoneCall className="w-4 h-4" />
              Gọi ngay
            </button>
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 select-text">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-discord-muted px-4 select-none">
            <div className="w-14 h-14 rounded-full bg-discord-active flex items-center justify-center mb-3">
              {isDm ? <AtSign className="w-7 h-7" /> : <Hash className="w-7 h-7" />}
            </div>
            <p className="text-white font-semibold text-lg">
              Chào mừng đến với {isDm ? `@${channelTitle}` : `#${channelTitle}`}!
            </p>
            <p className="text-sm mt-1">
              Nhắn tin, gửi emoji hoặc dán ảnh trực tiếp bằng <kbd className="px-1.5 py-0.5 rounded bg-discord-panel text-xs">Ctrl+V</kbd>.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const prev = messages[idx - 1];
            const isGrouped =
              prev &&
              prev.userId === msg.userId &&
              new Date(msg.createdAt) - new Date(prev.createdAt) < 5 * 60 * 1000;

            const isMine = msg.userId === currentUser.id;
            const initials = (msg.displayName || msg.username || '?')[0].toUpperCase();
            const reactionEntries = Object.entries(msg.reactions || {}).filter(
              ([, users]) => Array.isArray(users) && users.length > 0
            );

            return (
              <div
                key={msg.id}
                className={`group relative flex items-start gap-3 hover:bg-discord-hover/50 -mx-2 px-2 py-1 rounded ${
                  isGrouped ? 'mt-0.5' : 'mt-2.5'
                }`}
              >
                {/* Hover quick-action bar */}
                {msg.userId !== 'system' && (
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-3 right-2 flex items-center gap-0.5 bg-discord-panel border border-white/10 rounded-lg px-1 py-0.5 shadow-lg z-10 select-none">
                    {onToggleReaction &&
                      MSG_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => onToggleReaction(msg.id, emoji)}
                          className="w-6 h-6 hover:bg-discord-active rounded text-xs flex items-center justify-center"
                          title={`Thả ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    {isMine && onDeleteMessage && (
                      <button
                        type="button"
                        onClick={() => onDeleteMessage(msg.id)}
                        className="w-6 h-6 hover:bg-discord-red/20 text-discord-muted hover:text-discord-red rounded flex items-center justify-center ml-0.5"
                        title="Xóa tin nhắn"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {!isGrouped ? (
                  <div
                    className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-white font-bold text-sm mt-0.5 select-none"
                    style={{ backgroundColor: msg.avatarColor || '#5865F2' }}
                  >
                    {initials}
                  </div>
                ) : (
                  <div className="w-9 shrink-0 text-[10px] text-discord-muted/0 group-hover:text-discord-muted text-right pt-1 select-none">
                    {formatTime(msg.createdAt)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  {!isGrouped && (
                    <div className="flex items-baseline gap-2">
                      <span
                        className={`font-semibold text-sm ${
                          isMine ? 'text-sky-300' : 'text-white'
                        }`}
                      >
                        {msg.displayName || msg.username}
                      </span>
                      <span className="text-[11px] text-discord-muted">
                        {formatTime(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  {msg.content && (
                    <p className="text-sm text-discord-text break-words whitespace-pre-wrap leading-relaxed">
                      {renderMessageText(msg.content)}
                    </p>
                  )}

                  {msg.imageData && (
                    <img
                      src={msg.imageData}
                      alt="Hình ảnh đính kèm"
                      onClick={() => setLightboxImage(msg.imageData)}
                      className="mt-1.5 max-w-xs max-h-64 rounded-xl border border-white/10 cursor-zoom-in hover:brightness-105 transition object-cover"
                    />
                  )}

                  {reactionEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5 select-none">
                      {reactionEntries.map(([emoji, users]) => {
                        const reacted = users.includes(currentUser.id);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => onToggleReaction?.(msg.id, emoji)}
                            className={`px-2 py-0.5 rounded-full text-xs flex items-center gap-1 border transition ${
                              reacted
                                ? 'bg-discord-blurple/25 border-discord-blurple text-white'
                                : 'bg-discord-panel border-white/10 text-discord-text hover:border-white/25'
                            }`}
                          >
                            <span>{emoji}</span>
                            <span className="text-[11px] font-medium">{users.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Typing indicator */}
      <div className="h-5 px-4 text-xs text-discord-muted flex items-center shrink-0">
        {typingUsers.length > 0 && (
          <span className="animate-pulse">{typingUsers.join(', ')} đang nhập...</span>
        )}
      </div>

      {/* Pending image preview */}
      {pendingImage && (
        <div className="px-4 pb-2 shrink-0">
          <div className="relative inline-block bg-discord-panel p-1.5 rounded-xl border border-white/10">
            <img
              src={pendingImage}
              alt="Xem trước ảnh"
              className="h-24 rounded-lg object-contain"
            />
            <button
              type="button"
              onClick={() => setPendingImage(null)}
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-discord-red text-white flex items-center justify-center shadow-lg"
              title="Bỏ ảnh"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSend} className="px-4 pb-4 pt-1 relative shrink-0">
        {showEmojis && (
          <div className="absolute bottom-16 right-6 bg-discord-panel border border-white/10 rounded-xl p-2 flex gap-1.5 shadow-xl z-20">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setText((prev) => prev + emoji)}
                className="w-8 h-8 hover:bg-discord-active rounded-lg text-lg flex items-center justify-center transition"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleFileSelect(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="flex items-center gap-1.5 bg-discord-input rounded-lg px-2.5 py-2 border border-white/5 focus-within:border-white/15">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-discord-muted hover:text-white p-1 transition shrink-0"
            title="Gửi hình ảnh (hoặc Ctrl+V để dán ảnh)"
          >
            <ImagePlus className="w-5 h-5" />
          </button>
          <input
            type="text"
            value={text}
            onChange={handleChange}
            onPaste={handlePaste}
            placeholder={`Nhắn tin tới ${isDm ? '@' : '#'}${channelTitle}...`}
            className="flex-1 bg-transparent text-sm text-white placeholder-discord-muted focus:outline-none min-w-0"
          />
          <button
            type="button"
            onClick={() => setShowEmojis((v) => !v)}
            className="text-discord-muted hover:text-white p-1 transition shrink-0"
            title="Chèn Emoji"
          >
            <Smile className="w-5 h-5" />
          </button>
          <button
            type="submit"
            disabled={!text.trim() && !pendingImage}
            className="text-discord-blurple hover:text-white disabled:opacity-40 p-1 transition shrink-0"
            title="Gửi"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </form>
    </div>
  );
}
