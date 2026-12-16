import * as ort from 'onnxruntime-web';
import { DenoiseState, Rnnoise } from '@shiguredo/rnnoise-wasm';

export interface AudioProcessingTelemetry {
  rms: number;
  vadProb: number;
  rnnoiseActive: boolean;
  sileroVadActive: boolean;
  isSpeech: boolean;
  recordedSeconds: number;
  waveform: Float32Array;
}

export class AdvancedAudioProcessor {
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private highPassFilter: BiquadFilterNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;

  private rnnoise: Rnnoise | null = null;
  private denoiseState: DenoiseState | null = null;
  private rnnoiseBuffer: number[] = [];

  private vadSession: ort.InferenceSession | null = null;
  private vadState = new Float32Array(2 * 1 * 128);
  private vadAccum: number[] = [];
  private vadQueue: Promise<void> = Promise.resolve();

  private recorded16kChunks: Float32Array[] = [];
  private total16kSamples = 0;

  private noiseReductionEnabled = true;
  private isCapturing = false;
  private lastVadProb = 0;
  private lastRnnoiseVad = 0;

  private onTelemetryCb: ((t: AudioProcessingTelemetry) => void) | null = null;
  private onPcm16kChunkCb: ((chunk: Float32Array) => void) | null = null;

  setNoiseReductionEnabled(enabled: boolean) {
    this.noiseReductionEnabled = enabled;
  }

  async initDspModules(): Promise<{ rnnoiseReady: boolean; sileroReady: boolean }> {
    if (!this.rnnoise) {
      try {
        this.rnnoise = await Rnnoise.load();
      } catch {
        this.rnnoise = null;
      }
    }

    if (!this.vadSession) {
      try {
        ort.env.wasm.wasmPaths = {
          wasm: `${window.location.origin}/ort/ort-wasm-simd-threaded.jsep.wasm`,
        };
        ort.env.wasm.numThreads = 1;
        this.vadSession = await ort.InferenceSession.create('/models/vad/silero_vad.onnx', {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
      } catch {
        this.vadSession = null;
      }
    }

    return {
      rnnoiseReady: Boolean(this.rnnoise),
      sileroReady: Boolean(this.vadSession),
    };
  }

  /**
   * Starts microphone capture with hardware AEC/NS/AGC + 85Hz high-pass rumble cut +
   * soft dynamics compressor + RNNoise WASM + Silero VAD.
   * Pass capturePcmStream=false when Web SpeechRecognition needs exclusive mobile mic ownership.
   */
  async startCapture(options: {
    noiseReduction: boolean;
    onTelemetry: (t: AudioProcessingTelemetry) => void;
    onPcm16kChunk?: (chunk: Float32Array) => void;
  }): Promise<void> {
    if (this.isCapturing) return;

    this.noiseReductionEnabled = options.noiseReduction;
    this.onTelemetryCb = options.onTelemetry;
    this.onPcm16kChunkCb = options.onPcm16kChunk ?? null;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('এই ব্রাউজারে মাইক্রোফোন অডিও ক্যাপচার সমর্থিত নয়।');
    }

    // Request mic immediately inside user interaction
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: options.noiseReduction,
        autoGainControl: true,
      },
    });

    await this.initDspModules();

    if (this.rnnoise && !this.denoiseState) {
      this.denoiseState = this.rnnoise.createDenoiseState();
    }

    this.rnnoiseBuffer = [];
    this.vadAccum = [];
    this.vadState = new Float32Array(2 * 1 * 128);
    this.recorded16kChunks = [];
    this.total16kSamples = 0;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    // 48kHz aligns cleanly with RNNoise 480-sample 10ms frames
    try {
      this.audioCtx = new AudioCtx({ sampleRate: 48000 });
    } catch {
      this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }

    const nativeRate = this.audioCtx.sampleRate;
    this.sourceNode = this.audioCtx.createMediaStreamSource(this.micStream);

    // 85Hz High-Pass Filter cuts wind, AC hum & handling rumble without touching vocal warmth
    this.highPassFilter = this.audioCtx.createBiquadFilter();
    this.highPassFilter.type = 'highpass';
    this.highPassFilter.frequency.value = 85;
    this.highPassFilter.Q.value = 0.707;

    // Gentle AGC / Limiter prevents clipping distortion while boosting weak mic input
    this.compressorNode = this.audioCtx.createDynamicsCompressor();
    this.compressorNode.threshold.value = -24;
    this.compressorNode.knee.value = 18;
    this.compressorNode.ratio.value = 4;
    this.compressorNode.attack.value = 0.005;
    this.compressorNode.release.value = 0.12;

    this.processorNode = this.audioCtx.createScriptProcessor(2048, 1, 1);
    this.isCapturing = true;

    this.processorNode.onaudioprocess = (ev) => {
      if (!this.isCapturing) return;
      const input = ev.inputBuffer.getChannelData(0);

      let cleanAudio: Float32Array;
      if (this.noiseReductionEnabled && this.rnnoise && this.denoiseState) {
        cleanAudio = this.applyRnnoise48k(input, nativeRate);
      } else {
        cleanAudio = new Float32Array(input);
      }

      const pcm16k = downsampleLinear(cleanAudio, nativeRate, 16000);
      this.recorded16kChunks.push(pcm16k);
      this.total16kSamples += pcm16k.length;
      this.onPcm16kChunkCb?.(pcm16k);

      let sumSq = 0;
      for (let i = 0; i < pcm16k.length; i++) {
        sumSq += pcm16k[i] * pcm16k[i];
        this.vadAccum.push(pcm16k[i]);
      }
      const rms = Math.sqrt(sumSq / Math.max(1, pcm16k.length));

      if (this.vadSession && this.vadAccum.length >= 512) {
        const chunk = new Float32Array(this.vadAccum.splice(0, 512));
        this.vadQueue = this.vadQueue.then(async () => {
          if (!this.isCapturing || !this.vadSession) return;
          const res = await this.vadSession.run({
            input: new ort.Tensor('float32', chunk, [1, 512]),
            state: new ort.Tensor('float32', this.vadState, [2, 1, 128]),
            sr: new ort.Tensor('int64', BigInt64Array.from([16000n]), [1]),
          });
          const sileroProb = (res.output.data as Float32Array)[0] ?? 0;
          this.vadState = new Float32Array(res.stateN.data as Float32Array);
          this.lastVadProb =
            this.noiseReductionEnabled && this.denoiseState
              ? Math.max(sileroProb, this.lastRnnoiseVad * 0.85)
              : sileroProb;
          this.emitTelemetry(rms, pcm16k);
        });
      } else {
        if (this.vadAccum.length > 2048) {
          this.vadAccum.splice(0, this.vadAccum.length - 1024);
        }
        this.lastVadProb = Math.min(1, Math.max(rms * 10, this.lastRnnoiseVad));
        this.emitTelemetry(rms, pcm16k);
      }
    };

    const silentGain = this.audioCtx.createGain();
    silentGain.gain.value = 0;

    this.sourceNode.connect(this.highPassFilter);
    this.highPassFilter.connect(this.compressorNode);
    this.compressorNode.connect(this.processorNode);
    this.processorNode.connect(silentGain);
    silentGain.connect(this.audioCtx.destination);
  }

  private applyRnnoise48k(input: Float32Array, nativeRate: number): Float32Array {
    if (!this.rnnoise || !this.denoiseState) return input;
    const frameSize = this.rnnoise.frameSize; // 480
    const samples48k = nativeRate === 48000 ? input : downsampleLinear(input, nativeRate, 48000);

    for (let i = 0; i < samples48k.length; i++) {
      this.rnnoiseBuffer.push(samples48k[i]);
    }

    const denoised48k: number[] = [];
    while (this.rnnoiseBuffer.length >= frameSize) {
      const frame = new Float32Array(frameSize);
      for (let i = 0; i < frameSize; i++) {
        // RNNoise expects signed 16-bit range [-32768, 32767]
        frame[i] = Math.max(-32768, Math.min(32767, this.rnnoiseBuffer[i] * 32767.0));
      }
      this.rnnoiseBuffer.splice(0, frameSize);

      const vad = this.denoiseState.processFrame(frame);
      this.lastRnnoiseVad = vad;

      for (let i = 0; i < frameSize; i++) {
        denoised48k.push(Math.max(-1, Math.min(1, frame[i] / 32767.0)));
      }
    }

    if (denoised48k.length === 0) {
      return new Float32Array(0);
    }

    const out48k = new Float32Array(denoised48k);
    return nativeRate === 48000 ? out48k : downsampleLinear(out48k, 48000, nativeRate);
  }

  private emitTelemetry(rms: number, waveform: Float32Array) {
    this.onTelemetryCb?.({
      rms,
      vadProb: this.lastVadProb,
      rnnoiseActive: this.noiseReductionEnabled && Boolean(this.denoiseState),
      sileroVadActive: Boolean(this.vadSession),
      isSpeech: this.lastVadProb >= 0.35 || rms >= 0.015,
      recordedSeconds: Number((this.total16kSamples / 16000).toFixed(1)),
      waveform,
    });
  }

  getRecordedPcm16k(): Float32Array {
    const out = new Float32Array(this.total16kSamples);
    let offset = 0;
    for (const chunk of this.recorded16kChunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }

  clearRecordedAudio() {
    this.recorded16kChunks = [];
    this.total16kSamples = 0;
  }

  async stopCapture(): Promise<Float32Array> {
    this.isCapturing = false;
    const pcm = this.getRecordedPcm16k();

    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.compressorNode) {
      this.compressorNode.disconnect();
      this.compressorNode = null;
    }
    if (this.highPassFilter) {
      this.highPassFilter.disconnect();
      this.highPassFilter = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioCtx) {
      await this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.denoiseState) {
      this.denoiseState.destroy();
      this.denoiseState = null;
    }

    return pcm;
  }
}

export function downsampleLinear(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

/**
 * Lightweight browser WAV (16kHz Mono 16-bit PCM) converter — avoids bloated FFmpeg WASM binary overhead.
 */
export function encodeWav16kMono(pcm16k: Float32Array): Blob {
  const numSamples = pcm16k.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, 16000, true); // Sample rate
  view.setUint32(28, 32000, true); // Byte rate (16000 * 1 * 2)
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, pcm16k[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
