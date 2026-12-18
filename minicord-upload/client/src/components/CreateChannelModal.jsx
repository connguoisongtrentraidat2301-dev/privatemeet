import React, { useState } from 'react';
import { Hash, Volume2, X } from 'lucide-react';
import { apiFetch } from '../api';

export default function CreateChannelModal({ defaultType = 'text', onClose, onCreated }) {
  const [type, setType] = useState(defaultType);
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/api/channels', {
        method: 'POST',
        body: JSON.stringify({ name, type, topic })
      });
      onCreated(data.channel);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-discord-main rounded-2xl border border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-discord-panel border-b border-white/5 flex items-center justify-between">
          <h2 className="font-bold text-white">Tạo kênh mới</h2>
          <button onClick={onClose} className="text-discord-muted hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-discord-red/20 text-red-300 text-xs">{error}</div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setType('text')}
              className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                type === 'text'
                  ? 'bg-discord-blurple/20 border-discord-blurple text-white'
                  : 'bg-discord-sidebar border-white/5 text-discord-muted hover:text-white'
              }`}
            >
              <Hash className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Kênh Chat</p>
                <p className="text-[11px] opacity-75">Nhắn tin, gửi emoji</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setType('voice')}
              className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                type === 'voice'
                  ? 'bg-discord-green/20 border-discord-green text-white'
                  : 'bg-discord-sidebar border-white/5 text-discord-muted hover:text-white'
              }`}
            >
              <Volume2 className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-sm font-semibold">Phòng Call</p>
                <p className="text-[11px] opacity-75">Voice, Video, Share</p>
              </div>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-discord-muted mb-1.5">
              Tên kênh
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={type === 'voice' ? 'vd: Học bài / Xem phim' : 'vd: share-meme'}
              required
              maxLength={32}
              className="w-full px-3 py-2 rounded-lg bg-discord-rail text-white text-sm border border-white/10 focus:outline-none focus:border-discord-blurple"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-discord-muted mb-1.5">
              Mô tả ngắn (tuỳ chọn)
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Nội dung kênh..."
              maxLength={100}
              className="w-full px-3 py-2 rounded-lg bg-discord-rail text-white text-sm border border-white/10 focus:outline-none focus:border-discord-blurple"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-discord-active hover:bg-white/15 text-sm text-white"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-discord-blurple hover:bg-discord-blurpleHover disabled:opacity-50 text-sm font-semibold text-white"
            >
              {loading ? 'Đang tạo...' : 'Tạo kênh'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
