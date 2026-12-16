import * as ort from 'onnxruntime-web';

export type WakeWordModelId = 'hey_jarvis_v0.1' | 'hey_mycroft_v0.1' | 'alexa_v0.1';

export interface WakeWordModelMeta {
  id: WakeWordModelId;
  label: string;
  phrase: string;
  file: string;
  sizeLabel: string;
}

export const OPENWAKEWORD_MODELS: WakeWordModelMeta[] = [
  {
    id: 'hey_jarvis_v0.1',
    label: 'Hey Jarvis',
    phrase: 'Hey Jarvis',
    file: '/models/openwakeword/hey_jarvis_v0.1.onnx',
    sizeLabel: '1.2 MB',
  },
  {
    id: 'hey_mycroft_v0.1',
    label: 'Hey Mycroft',
    phrase: 'Hey Mycroft',
    file: '/models/openwakeword/hey_mycroft_v0.1.onnx',
    sizeLabel: '838 KB',
  },
  {
    id: 'alexa_v0.1',
    label: 'Alexa',
    phrase: 'Alexa',
    file: '/models/openwakeword/alexa_v0.1.onnx',
    sizeLabel: '835 KB',
  },
];

export interface DetectionFrame {
  vadProb: number;
  rms: number;
  scores: Record<WakeWordModelId, number>;
  waveform: Float32Array;
  latencyMs: number;
}

export interface DetectionEvent {
  id: string;
  modelId: string;
  label: string;
  score: number;
  timestamp: number;
  source: 'onnx' | 'custom-tfjs';
}

const TARGET_SAMPLE_RATE = 16000;
const STEP_SAMPLES = 1280; // 80ms @ 16kHz
const MEL_OVERLAP_SAMPLES = 480; // 30ms context -> 1760 total gives 8 mel frames
const MEL_BINS = 32;
const MEL_FRAMES_WINDOW = 76;
const EMBEDDING_DIM = 96;
const EMBEDDING_WINDOW = 16;
const VAD_CHUNK_SAMPLES = 512;

export class OnnxWakeWordEngine {
  private melSession: ort.InferenceSession | null = null;
  private embSession: ort.InferenceSession | null = null;
  private vadSession: ort.InferenceSession | null = null;
  private wakeSessions: Partial<Record<WakeWordModelId, ort.InferenceSession>> = {};

  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;

  private isInitialized = false;
  private isRunning = false;
  private processingQueue: Promise<void> = Promise.resolve();

  // Audio resampling & buffering
  private resampleBuffer: number[] = [];
  private prevOverlap = new Float32Array(MEL_OVERLAP_SAMPLES);
  private melBuffer: Float32Array[] = [];
  private embeddingBuffer: Float32Array[] = [];
  private vadSampleAccum: number[] = [];
  private vadState = new Float32Array(2 * 1 * 128);
  private lastVadProb = 0;

  // Config
  private enabledModels: Set<WakeWordModelId> = new Set(['hey_jarvis_v0.1', 'hey_mycroft_v0.1', 'alexa_v0.1']);
  private useVadGate = true;

  async init(onProgress?: (msg: string) => void): Promise<void> {
    if (this.isInitialized) return;

    ort.env.wasm.wasmPaths = {
      wasm: `${window.location.origin}/ort/ort-wasm-simd-threaded.jsep.wasm`,
    };
    ort.env.wasm.numThreads = 1;

    const sessionOpts: ort.InferenceSession.SessionOptions = {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    };

    onProgress?.('মেল-স্পেক্ট্রোগ্রাম ও এম্বেডিং মডেল লোড হচ্ছে...');
    const [mel, emb, vad] = await Promise.all([
      ort.InferenceSession.create('/models/openwakeword/melspectrogram.onnx', sessionOpts),
      ort.InferenceSession.create('/models/openwakeword/embedding_model.onnx', sessionOpts),
      ort.InferenceSession.create('/models/vad/silero_vad.onnx', sessionOpts),
    ]);

    this.melSession = mel;
    this.embSession = emb;
    this.vadSession = vad;

    onProgress?.('Wake Word ক্লাসিফায়ার (.onnx) লোড হচ্ছে...');
    for (const meta of OPENWAKEWORD_MODELS) {
      this.wakeSessions[meta.id] = await ort.InferenceSession.create(meta.file, sessionOpts);
    }

    this.resetBuffers();
    this.isInitialized = true;
  }

  setEnabledModels(models: WakeWordModelId[]) {
    this.enabledModels = new Set(models);
  }

  setUseVadGate(enabled: boolean) {
    this.useVadGate = enabled;
  }

  private resetBuffers() {
    this.resampleBuffer = [];
    this.prevOverlap.fill(0);
    this.melBuffer = Array.from({ length: MEL_FRAMES_WINDOW }, () => new Float32Array(MEL_BINS));
    this.embeddingBuffer = Array.from({ length: EMBEDDING_WINDOW }, () => new Float32Array(EMBEDDING_DIM));
    this.vadSampleAccum = [];
    this.vadState = new Float32Array(2 * 1 * 128);
    this.lastVadProb = 0;
  }

  async startMicrophone(
    onFrame: (frame: DetectionFrame) => void,
    onError?: (err: string) => void
  ): Promise<void> {
    if (this.isRunning) return;
    await this.init();

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'মাইক্রোফোন অ্যাক্সেস পাওয়া যায়নি।';
      onError?.(msg);
      throw err;
    }

    this.resetBuffers();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new AudioCtx();
    const nativeRate = this.audioCtx.sampleRate;

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.micStream);
    this.processorNode = this.audioCtx.createScriptProcessor(2048, 1, 1);

    this.isRunning = true;

    this.processorNode.onaudioprocess = (event) => {
      if (!this.isRunning) return;
      const input = event.inputBuffer.getChannelData(0);
      const downsampled = this.downsampleLinear(input, nativeRate, TARGET_SAMPLE_RATE);

      for (let i = 0; i < downsampled.length; i++) {
        this.resampleBuffer.push(downsampled[i]);
      }

      while (this.resampleBuffer.length >= STEP_SAMPLES) {
        const chunk = new Float32Array(this.resampleBuffer.splice(0, STEP_SAMPLES));
        this.processingQueue = this.processingQueue.then(async () => {
          if (!this.isRunning) return;
          const frame = await this.processStepChunk(chunk);
          onFrame(frame);
        });
      }
    };

    // Connect through muted gain node so ScriptProcessor fires without audio feedback
    const silentGain = this.audioCtx.createGain();
    silentGain.gain.value = 0;
    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(silentGain);
    silentGain.connect(this.audioCtx.destination);
  }

  async stopMicrophone(): Promise<void> {
    this.isRunning = false;
    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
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
      await this.audioCtx.close();
      this.audioCtx = null;
    }
  }

  async processAudioBuffer(
    audioBuffer: AudioBuffer,
    onProgress?: (frame: DetectionFrame, progressPct: number) => void
  ): Promise<{ maxScores: Record<WakeWordModelId, number> }> {
    await this.init();
    this.resetBuffers();

    const mono = audioBuffer.getChannelData(0);
    const resampled = this.downsampleLinear(mono, audioBuffer.sampleRate, TARGET_SAMPLE_RATE);

    const maxScores: Record<WakeWordModelId, number> = {
      'hey_jarvis_v0.1': 0,
      'hey_mycroft_v0.1': 0,
      'alexa_v0.1': 0,
    };

    const totalSteps = Math.max(1, Math.floor(resampled.length / STEP_SAMPLES));
    for (let offset = 0, step = 0; offset + STEP_SAMPLES <= resampled.length; offset += STEP_SAMPLES, step++) {
      const chunk = resampled.subarray(offset, offset + STEP_SAMPLES);
      const frame = await this.processStepChunk(chunk);
      (Object.keys(maxScores) as WakeWordModelId[]).forEach((id) => {
        if (frame.scores[id] > maxScores[id]) {
          maxScores[id] = frame.scores[id];
        }
      });
      onProgress?.(frame, Math.round(((step + 1) / totalSteps) * 100));
    }

    return { maxScores };
  }

  private async processStepChunk(chunk: Float32Array): Promise<DetectionFrame> {
    const startTime = performance.now();

    // 1. RMS energy
    let sumSq = 0;
    for (let i = 0; i < chunk.length; i++) {
      sumSq += chunk[i] * chunk[i];
    }
    const rms = Math.sqrt(sumSq / chunk.length);

    // 2. Silero VAD (512-sample chunks)
    for (let i = 0; i < chunk.length; i++) {
      this.vadSampleAccum.push(chunk[i]);
    }
    while (this.vadSampleAccum.length >= VAD_CHUNK_SAMPLES && this.vadSession) {
      const vadChunk = new Float32Array(this.vadSampleAccum.splice(0, VAD_CHUNK_SAMPLES));
      const vadRes = await this.vadSession.run({
        input: new ort.Tensor('float32', vadChunk, [1, VAD_CHUNK_SAMPLES]),
        state: new ort.Tensor('float32', this.vadState, [2, 1, 128]),
        sr: new ort.Tensor('int64', BigInt64Array.from([16000n]), [1]),
      });
      this.lastVadProb = (vadRes.output.data as Float32Array)[0] ?? 0;
      this.vadState = new Float32Array(vadRes.stateN.data as Float32Array);
    }

    const scores: Record<WakeWordModelId, number> = {
      'hey_jarvis_v0.1': 0,
      'hey_mycroft_v0.1': 0,
      'alexa_v0.1': 0,
    };

    // 3. Melspectrogram (1760 samples scaled to int16 float range)
    if (this.melSession && this.embSession) {
      const melInput = new Float32Array(MEL_OVERLAP_SAMPLES + STEP_SAMPLES);
      for (let i = 0; i < MEL_OVERLAP_SAMPLES; i++) {
        melInput[i] = this.prevOverlap[i] * 32767.0;
      }
      for (let i = 0; i < STEP_SAMPLES; i++) {
        melInput[MEL_OVERLAP_SAMPLES + i] = chunk[i] * 32767.0;
      }
      this.prevOverlap.set(chunk.subarray(STEP_SAMPLES - MEL_OVERLAP_SAMPLES));

      const melRes = await this.melSession.run({
        [this.melSession.inputNames[0]]: new ort.Tensor('float32', melInput, [1, melInput.length]),
      });
      const melTensor = melRes[this.melSession.outputNames[0]];
      const melData = melTensor.data as Float32Array;
      const framesProduced = melTensor.dims[2] ?? Math.floor(melData.length / MEL_BINS);

      for (let f = 0; f < framesProduced; f++) {
        const frame = new Float32Array(MEL_BINS);
        for (let b = 0; b < MEL_BINS; b++) {
          frame[b] = melData[f * MEL_BINS + b] / 10.0 + 2.0;
        }
        this.melBuffer.push(frame);
      }
      if (this.melBuffer.length > MEL_FRAMES_WINDOW) {
        this.melBuffer.splice(0, this.melBuffer.length - MEL_FRAMES_WINDOW);
      }

      // 4. Embedding model on [1, 76, 32, 1]
      const embFlat = new Float32Array(MEL_FRAMES_WINDOW * MEL_BINS);
      for (let f = 0; f < MEL_FRAMES_WINDOW; f++) {
        embFlat.set(this.melBuffer[f], f * MEL_BINS);
      }
      const embRes = await this.embSession.run({
        [this.embSession.inputNames[0]]: new ort.Tensor('float32', embFlat, [1, MEL_FRAMES_WINDOW, MEL_BINS, 1]),
      });
      const embVec = new Float32Array(embRes[this.embSession.outputNames[0]].data as Float32Array);
      this.embeddingBuffer.push(embVec);
      if (this.embeddingBuffer.length > EMBEDDING_WINDOW) {
        this.embeddingBuffer.shift();
      }

      // 5. Run enabled Wake Word classifiers (gated by VAD if enabled)
      const shouldClassify = !this.useVadGate || this.lastVadProb >= 0.25 || rms >= 0.015;
      if (shouldClassify) {
        const wwFlat = new Float32Array(EMBEDDING_WINDOW * EMBEDDING_DIM);
        for (let t = 0; t < EMBEDDING_WINDOW; t++) {
          wwFlat.set(this.embeddingBuffer[t], t * EMBEDDING_DIM);
        }
        const wwTensor = new ort.Tensor('float32', wwFlat, [1, EMBEDDING_WINDOW, EMBEDDING_DIM]);

        for (const id of this.enabledModels) {
          const session = this.wakeSessions[id];
          if (!session) continue;
          const res = await session.run({ [session.inputNames[0]]: wwTensor });
          const prob = (res[session.outputNames[0]].data as Float32Array)[0] ?? 0;
          scores[id] = Math.max(0, Math.min(1, prob));
        }
      }
    }

    return {
      vadProb: this.lastVadProb,
      rms,
      scores,
      waveform: chunk,
      latencyMs: performance.now() - startTime,
    };
  }

  private downsampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
    if (fromRate === toRate) return input;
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
}
