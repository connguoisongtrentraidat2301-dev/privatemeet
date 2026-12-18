import React, { useState } from 'react';
import { X, Save } from 'lucide-react';
import { apiFetch } from '../api';

const AVATAR_COLORS = [
  '#5865F2',
  '#23A559',
  '#F0B232',
  '#F23F42',
  '#EB459E',
  '#00A8FC',
  '#9B59B6'
];

export default function ProfileModal({ user, onClose, onUpdated }) {
  const [displayName, setDisplayName] = useState(user.displayName || user.username);
  const [statusText, setStatusText] = useState(user.statusText || '');
  const [avatarColor, setAvatarColor] = useState(user.avatarColor || '#5865F2');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const data = await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, statusText, avatarColor })
      });
      onUpdated(data.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-discord-main rounded-2xl border border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-discord-panel border-b border-white/5 flex items-center justify-between">
          <h2 className="font-bold text-white">Cài đặt tài khoản</h2>
          <button onClick={onClose} className="text-discord-muted hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="flex items-center gap-4 bg-discord-sidebar p-3.5 rounded-xl border border-white/5">
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center text-2xl font-bold text-white shrink-0"
              style={{ backgroundColor: avatarColor }}
            >
              {(displayName || user.username)[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-white truncate">{displayName || user.username}</p>
              <p className="text-xs text-discord-muted truncate">@{user.username}</p>
              {statusText && <p className="text-xs text-sky-300 truncate mt-0.5">{statusText}</p>}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-discord-red/20 text-red-300 text-xs">{error}</div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase text-discord-muted mb-1.5">
              Tên hiển thị
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={32}
              required
              className="w-full px-3 py-2 rounded-lg bg-discord-rail text-white text-sm border border-white/10 focus:outline-none focus:border-discord-blurple"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-discord-muted mb-1.5">
              Trạng thái tùy chỉnh
            </label>
            <input
              type="text"
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              maxLength={60}
              placeholder="vd: Đang chill nghe nhạc 🎧"
              className="w-full px-3 py-2 rounded-lg bg-discord-rail text-white text-sm border border-white/10 focus:outline-none focus:border-discord-blurple"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-discord-muted mb-1.5">
              Màu Avatar
            </label>
            <div className="flex items-center gap-2.5">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAvatarColor(c)}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    avatarColor === c ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-discord-active hover:bg-white/15 text-sm text-white"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-discord-blurple hover:bg-discord-blurpleHover disabled:opacity-50 text-sm font-semibold text-white flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
