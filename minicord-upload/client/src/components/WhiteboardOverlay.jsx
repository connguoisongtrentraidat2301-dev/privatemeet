import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Trash2, X } from 'lucide-react';

const COLORS = ['#ffffff', '#f23f42', '#23a559', '#f0b232', '#5865f2', '#eb459e'];

export default function WhiteboardOverlay({ socket, roomId, onClose }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const strokesRef = useRef([]);
  const [color, setColor] = useState('#f0b232');
  const [lineWidth, setLineWidth] = useState(3);

  const drawSegment = (ctx, x0, y0, x1, y1, strokeColor, width) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const redrawAll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokesRef.current) {
      drawSegment(
        ctx,
        s.x0 * canvas.width,
        s.y0 * canvas.height,
        s.x1 * canvas.width,
        s.y1 * canvas.height,
        s.color,
        s.width
      );
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth;
    canvas.height = parent.clientHeight;
    redrawAll();

    const handleResize = () => {
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
      redrawAll();
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!socket || !roomId) return;

    const onSync = ({ strokes }) => {
      strokesRef.current = strokes || [];
      redrawAll();
    };

    const onRemoteDraw = ({ stroke }) => {
      strokesRef.current.push(stroke);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      drawSegment(
        ctx,
        stroke.x0 * canvas.width,
        stroke.y0 * canvas.height,
        stroke.x1 * canvas.width,
        stroke.y1 * canvas.height,
        stroke.color,
        stroke.width
      );
    };

    const onRemoteClear = () => {
      strokesRef.current = [];
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    };

    socket.on('whiteboard-sync', onSync);
    socket.on('whiteboard-draw', onRemoteDraw);
    socket.on('whiteboard-clear', onRemoteClear);
    socket.emit('whiteboard-request-sync', { roomId });

    return () => {
      socket.off('whiteboard-sync', onSync);
      socket.off('whiteboard-draw', onRemoteDraw);
      socket.off('whiteboard-clear', onRemoteClear);
    };
  }, [socket, roomId]);

  const getRelativePoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  const handleDown = (e) => {
    drawingRef.current = true;
    lastPointRef.current = getRelativePoint(e);
  };

  const handleMove = (e) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getRelativePoint(e);

    const stroke = {
      x0: lastPointRef.current.x / canvas.width,
      y0: lastPointRef.current.y / canvas.height,
      x1: pt.x / canvas.width,
      y1: pt.y / canvas.height,
      color,
      width: lineWidth
    };

    strokesRef.current.push(stroke);
    drawSegment(ctx, lastPointRef.current.x, lastPointRef.current.y, pt.x, pt.y, color, lineWidth);

    if (socket && roomId) {
      socket.emit('whiteboard-draw', { roomId, stroke });
    }
    lastPointRef.current = pt;
  };

  const handleUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClear = () => {
    strokesRef.current = [];
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    if (socket && roomId) {
      socket.emit('whiteboard-clear', { roomId });
    }
  };

  return (
    <div className="absolute inset-0 z-20 bg-black/55 backdrop-blur-[2px] flex flex-col">
      <div className="min-h-12 py-2 px-3 bg-discord-panel/95 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className="text-xs sm:text-sm font-semibold text-white hidden sm:inline">Bảng vẽ</span>
          <div className="flex items-center gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  setColor(c);
                  if (lineWidth > 10) setLineWidth(3);
                }}
                className={`w-5 h-5 rounded-full transition-transform ${
                  color === c ? 'ring-2 ring-white scale-110' : 'opacity-80'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            onClick={() => setLineWidth((w) => (w === 3 ? 7 : 3))}
            className="px-2 py-1 rounded bg-discord-input text-xs text-white hover:bg-discord-active"
          >
            {lineWidth <= 3 ? 'Mảnh' : 'Đậm'}
          </button>
          <button
            onClick={() => {
              setColor('#111214');
              setLineWidth(16);
            }}
            className="p-1.5 rounded bg-discord-input text-discord-muted hover:text-white"
            title="Tẩy"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleClear}
            className="flex items-center gap-1 px-2 py-1 rounded bg-discord-red/20 text-red-300 hover:bg-discord-red/30 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa</span>
          </button>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg bg-discord-input hover:bg-discord-active text-white shrink-0"
          title="Đóng bảng vẽ"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 relative cursor-crosshair touch-none">
        <canvas
          ref={canvasRef}
          onMouseDown={handleDown}
          onMouseMove={handleMove}
          onMouseUp={handleUp}
          onMouseLeave={handleUp}
          onTouchStart={handleDown}
          onTouchMove={handleMove}
          onTouchEnd={handleUp}
          className="w-full h-full block"
        />
      </div>
    </div>
  );
}
