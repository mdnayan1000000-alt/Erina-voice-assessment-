import '@tensorflow/tfjs';
import * as speechCommands from '@tensorflow-models/speech-commands';

export interface CustomTrainProgress {
  epoch: number;
  totalEpochs: number;
  loss: number;
  accuracy: number;
}

export interface CustomPrediction {
  scores: Record<string, number>;
  topLabel: string;
  topScore: number;
}

const LOCAL_SAVED_KEY = 'indexeddb://offline-custom-wakeword-v1';
const LOCAL_META_KEY = 'offline_custom_wakeword_labels_v1';

export class CustomWakeWordTrainer {
  private baseRecognizer: speechCommands.SpeechCommandRecognizer | null = null;
  private transferRecognizer: speechCommands.TransferSpeechCommandRecognizer | null = null;
  private isTrained = false;

  async init(): Promise<void> {
    if (this.baseRecognizer && this.transferRecognizer) return;

    const origin = window.location.origin;
    const modelUrl = `${origin}/models/speech-commands/model.json`;
    const metadataUrl = `${origin}/models/speech-commands/metadata.json`;

    this.baseRecognizer = speechCommands.create('BROWSER_FFT', undefined, modelUrl, metadataUrl);
    await this.baseRecognizer.ensureModelLoaded();
    this.transferRecognizer = this.baseRecognizer.createTransfer('custom-wakeword-studio');
  }

  async collectSample(label: string): Promise<number> {
    await this.init();
    if (!this.transferRecognizer) throw new Error('Trainer not initialized');
    await this.transferRecognizer.collectExample(label);
    this.isTrained = false;
    const counts = this.transferRecognizer.countExamples();
    return counts[label] ?? 0;
  }

  getExampleCounts(): Record<string, number> {
    if (!this.transferRecognizer) return {};
    try {
      return this.transferRecognizer.countExamples();
    } catch {
      return {};
    }
  }

  clearAllExamples(): void {
    if (!this.transferRecognizer) return;
    this.transferRecognizer.clearExamples();
    this.isTrained = false;
  }

  clearLabelExamples(label: string): void {
    if (!this.transferRecognizer) return;
    const examples = this.transferRecognizer.getExamples(label);
    for (const item of examples) {
      this.transferRecognizer.removeExample(item.uid);
    }
    this.isTrained = false;
  }

  async train(
    epochs = 25,
    onEpoch?: (progress: CustomTrainProgress) => void
  ): Promise<{ finalLoss: number; finalAcc: number }> {
    await this.init();
    if (!this.transferRecognizer) throw new Error('Trainer not initialized');

    let finalLoss = 0;
    let finalAcc = 0;
    const counts = this.getExampleCounts();
    const hasBg = (counts['_background_noise_'] ?? 0) > 0;

    await this.transferRecognizer.train({
      epochs,
      augmentByMixingNoiseRatio: hasBg ? 0.25 : undefined,
      callback: {
        onEpochEnd: async (epoch, logs) => {
          finalLoss = Number(logs?.loss ?? 0);
          finalAcc = Number(logs?.acc ?? logs?.accuracy ?? 0);
          onEpoch?.({
            epoch: epoch + 1,
            totalEpochs: epochs,
            loss: finalLoss,
            accuracy: finalAcc,
          });
        },
      },
    });

    this.isTrained = true;
    return { finalLoss, finalAcc };
  }

  getWordLabels(): string[] {
    if (!this.transferRecognizer) return [];
    try {
      return this.transferRecognizer.wordLabels();
    } catch {
      return [];
    }
  }

  getIsTrained(): boolean {
    return this.isTrained;
  }

  async startListening(
    threshold: number,
    onPrediction: (pred: CustomPrediction) => void
  ): Promise<void> {
    if (!this.transferRecognizer || !this.isTrained) {
      throw new Error('প্রথমে কাস্টম মডেলটি ট্রেইন করুন।');
    }
    if (this.transferRecognizer.isListening()) {
      await this.transferRecognizer.stopListening();
    }

    const labels = this.transferRecognizer.wordLabels();
    await this.transferRecognizer.listen(
      async (result) => {
        const rawScores = result.scores as Float32Array;
        const scores: Record<string, number> = {};
        let topLabel = '';
        let topScore = 0;

        labels.forEach((label, idx) => {
          const val = rawScores[idx] ?? 0;
          scores[label] = val;
          if (val > topScore) {
            topScore = val;
            topLabel = label;
          }
        });

        onPrediction({ scores, topLabel, topScore });
      },
      {
        probabilityThreshold: Math.max(0.05, Math.min(0.95, threshold * 0.5)),
        overlapFactor: 0.5,
        invokeCallbackOnNoiseAndUnknown: true,
      }
    );
  }

  async stopListening(): Promise<void> {
    if (this.transferRecognizer?.isListening()) {
      await this.transferRecognizer.stopListening();
    }
  }

  isListening(): boolean {
    return this.transferRecognizer?.isListening() ?? false;
  }

  serializeDataset(): ArrayBuffer {
    if (!this.transferRecognizer) throw new Error('Trainer not initialized');
    return this.transferRecognizer.serializeExamples();
  }

  async loadDataset(buffer: ArrayBuffer): Promise<Record<string, number>> {
    await this.init();
    if (!this.transferRecognizer) throw new Error('Trainer not initialized');
    this.transferRecognizer.loadExamples(buffer, true);
    this.isTrained = false;
    return this.getExampleCounts();
  }

  async saveToBrowser(): Promise<void> {
    if (!this.transferRecognizer || !this.isTrained) {
      throw new Error('সেভ করার আগে মডেল ট্রেইন করুন।');
    }
    await this.transferRecognizer.save(LOCAL_SAVED_KEY);
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(this.getWordLabels()));
  }

  async exportModelDownloads(): Promise<void> {
    if (!this.transferRecognizer || !this.isTrained) {
      throw new Error('ডাউনলোড করার আগে মডেল ট্রেইন করুন।');
    }
    await this.transferRecognizer.save('downloads://custom-wakeword-model');
  }

  hasSavedBrowserModel(): boolean {
    return Boolean(localStorage.getItem(LOCAL_META_KEY));
  }
}
