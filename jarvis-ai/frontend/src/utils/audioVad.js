/**
 * Downsample Float32 PCM audio to targetSampleRate (16kHz) and encode as a 16-bit mono WAV Blob.
 */
export const encodeWavBlob = (chunks, inputSampleRate, targetSampleRate = 16000) => {
  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  let samples = merged;
  let outRate = inputSampleRate;

  if (inputSampleRate > targetSampleRate) {
    const ratio = inputSampleRate / targetSampleRate;
    const newLength = Math.max(1, Math.floor(merged.length / ratio));
    const downsampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j += 1) {
        sum += merged[j];
      }
      downsampled[i] = end > start ? sum / (end - start) : merged[start] || 0;
    }
    samples = downsampled;
    outRate = targetSampleRate;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (pos, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let dataOffset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(dataOffset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    dataOffset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
};

export const computeRmsLevel = (samples) => {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / samples.length);
};

/**
 * Capture microphone audio into a 16kHz mono WAV Blob with optional silence auto-stop.
 */
export const startWavRecorder = async ({
  autoStopOnSilence = true,
  speechThreshold = 0.018,
  silenceMs = 1350,
  minSpeechMs = 350,
  maxMs = 25000,
  onLevel,
  onComplete,
  onError,
} = {}) => {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!navigator?.mediaDevices?.getUserMedia || !AudioCtx) {
    throw new Error('Microphone recording is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

  const audioCtx = new AudioCtx();
  const sampleRate = audioCtx.sampleRate || 48000;
  const source = audioCtx.createMediaStreamSource(stream);
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(audioCtx.destination);

  const chunks = [];
  let finished = false;
  let detectedSpeech = false;
  const startedAt = Date.now();
  let speechStartAt = 0;
  let lastVoiceAt = startedAt;

  const cleanup = () => {
    try {
      processor.disconnect();
      processor.onaudioprocess = null;
    } catch {
      // ignore
    }
    try {
      audioCtx.close();
    } catch {
      // ignore
    }
    stream.getTracks().forEach((t) => t.stop());
    onLevel?.(0);
  };

  const stopAndFinalize = () => {
    if (finished) return null;
    finished = true;
    cleanup();
    if (!chunks.length) return null;
    const blob = encodeWavBlob(chunks, sampleRate, 16000);
    onComplete?.(blob);
    return blob;
  };

  processor.onaudioprocess = (event) => {
    if (finished) return;
    const copy = new Float32Array(event.inputBuffer.getChannelData(0));
    chunks.push(copy);

    const rms = computeRmsLevel(copy);
    onLevel?.(Math.min(1, rms * 14));

    const now = Date.now();
    if (rms >= speechThreshold) {
      if (!detectedSpeech) {
        detectedSpeech = true;
        speechStartAt = now;
      }
      lastVoiceAt = now;
    }

    const totalElapsed = now - startedAt;
    if (totalElapsed >= maxMs) {
      stopAndFinalize();
      return;
    }

    if (
      autoStopOnSilence &&
      detectedSpeech &&
      now - speechStartAt >= minSpeechMs &&
      now - lastVoiceAt >= silenceMs
    ) {
      stopAndFinalize();
    }
  };

  // Timeout safety if user says nothing at all in autoStopOnSilence mode
  const idleSafety = autoStopOnSilence
    ? setTimeout(() => {
        if (!finished && !detectedSpeech) {
          finished = true;
          cleanup();
          onError?.(new Error('No speech detected during voice recording.'));
        }
      }, 9000)
    : null;

  return {
    stop: () => {
      if (idleSafety) clearTimeout(idleSafety);
      return stopAndFinalize();
    },
    cancel: () => {
      if (finished) return;
      finished = true;
      if (idleSafety) clearTimeout(idleSafety);
      cleanup();
    },
  };
};
