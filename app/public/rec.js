// Tiny voice recorder shared by the app, the client thread and the inbox.
// Tap once to start, tap again to stop. Works on iPhone (audio/mp4) and Android/desktop (audio/webm).
window.CTGRecorder = function (onDone, onTick) {
  let rec = null, chunks = [], stream = null, t0 = 0, timer = null;
  const pickType = () => {
    const opts = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    if (!window.MediaRecorder) return '';
    return opts.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  };
  const api = {
    supported: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder),
    recording: false,
    async start() {
      if (api.recording) return;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const type = pickType();
      rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
      chunks = [];
      rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        const secs = Math.max(1, Math.round((Date.now() - t0) / 1000));
        const blob = new Blob(chunks, { type: (rec.mimeType || type || 'audio/webm').split(';')[0] });
        stream.getTracks().forEach((t) => t.stop());
        api.recording = false;
        onDone && onDone(blob, secs);
      };
      rec.start(1000);
      t0 = Date.now();
      api.recording = true;
      timer = setInterval(() => onTick && onTick(Math.round((Date.now() - t0) / 1000)), 500);
    },
    stop() {
      if (!api.recording) return;
      clearInterval(timer);
      rec.stop();
    },
    cancel() {
      if (!api.recording) return;
      clearInterval(timer);
      rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); api.recording = false; };
      rec.stop();
    },
  };
  return api;
};
window.CTGfmt = (s) => Math.floor(s / 60) + ':' + String(Math.round(s) % 60).padStart(2, '0');
