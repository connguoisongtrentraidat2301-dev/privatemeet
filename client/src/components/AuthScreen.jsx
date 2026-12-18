import React, { useState } from 'react';
import { Headphones, Sparkles } from 'lucide-react';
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

export default function AuthScreen({ onAuthSuccess }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { username, password }
          : { username, displayName, password, avatarColor };

      const data = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      localStorage.setItem('minicord_token', data.token);
      onAuthSuccess(data.user, data.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1e1f22] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-discord-blurple/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-discord-green/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-discord-main rounded-xl shadow-2xl border border-white/5 p-7 relative z-10">
        <div className="flex flex-col items-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-discord-blurple flex items-center justify-center shadow-lg mb-3">
            <Headphones className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">
            {mode === 'login' ? 'Chào mừng trở lại!' : 'Tạo tài khoản MiniCord'}
          </h1>
          <p className="text-sm text-discord-muted mt-1 text-center">
            {mode === 'login'
              ? 'Đăng nhập để nhắn tin, gọi video & share màn hình P2P.'
              : 'Miễn phí 100%, tạo nick trong 5 giây và gọi ngay.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-discord-red/15 border border-discord-red/40 text-red-300 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-discord-muted mb-1.5">
              Tên đăng nhập (Username)
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="vd: minhkhoi"
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-discord-rail text-white placeholder-discord-muted/50 border border-white/10 focus:outline-none focus:border-discord-blurple"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-discord-muted mb-1.5">
                  Tên hiển thị
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="vd: Minh Khôi"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-discord-rail text-white placeholder-discord-muted/50 border border-white/10 focus:outline-none focus:border-discord-blurple"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-discord-muted mb-1.5">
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
            </>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-discord-muted mb-1.5">
              Mật khẩu
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-discord-rail text-white placeholder-discord-muted/50 border border-white/10 focus:outline-none focus:border-discord-blurple"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-discord-blurple hover:bg-discord-blurpleHover disabled:opacity-50 text-white font-semibold transition flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {loading
              ? 'Đang xử lý...'
              : mode === 'login'
              ? 'Đăng nhập'
              : 'Tạo tài khoản'}
          </button>
        </form>

        <div className="mt-5 text-sm text-discord-muted text-center">
          {mode === 'login' ? (
            <>
              Chưa có tài khoản?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className="text-sky-400 hover:underline font-medium"
              >
                Đăng ký ngay
              </button>
            </>
          ) : (
            <>
              Đã có tài khoản?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className="text-sky-400 hover:underline font-medium"
              >
                Đăng nhập
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
