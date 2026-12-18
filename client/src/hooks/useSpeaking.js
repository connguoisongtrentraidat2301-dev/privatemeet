import { useEffect, useState } from 'react';

/**
 * Detects whether a MediaStream's audio track is currently producing speech
 * so we can display Discord's green speaking ring without causing excessive re-renders.
 */
export function useSpeaking(stream, enabled = true) {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!stream || !enabled) {
      setSpeaking(false);
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      setSpeaking(false);
      return;
    }

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;

    let ctx;
    let analyser;
    let source;
    let timer;

    try {
      ctx = new Ctx();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      source = ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let holdCount = 0;

      timer = setInterval(() => {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        if (avg > 14) {
          holdCount = 3;
          setSpeaking((prev) => (prev ? prev : true));
        } else if (holdCount > 0) {
          holdCount -= 1;
        } else {
          setSpeaking((prev) => (prev ? false : prev));
        }
      }, 120);
    } catch {
      setSpeaking(false);
    }

    return () => {
      clearInterval(timer);
      try {
        source?.disconnect();
        analyser?.disconnect();
        ctx?.close();
      } catch {
        // ignore cleanup error
      }
    };
  }, [stream, enabled]);

  return speaking;
}
