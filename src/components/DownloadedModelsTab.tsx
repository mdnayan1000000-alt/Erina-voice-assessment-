import { Download, FileCode2, FolderCheck } from 'lucide-react';

interface DownloadedArtifact {
  name: string;
  category: string;
  path: string;
  size: string;
  purpose: string;
}

const DOWNLOADED_ARTIFACTS: DownloadedArtifact[] = [
  {
    name: 'melspectrogram.onnx',
    category: 'OpenWakeWord Core',
    path: '/models/openwakeword/melspectrogram.onnx',
    size: '1.06 MB',
    purpose: 'অডিও থেকে মেল-স্পেক্ট্রোগ্রাম ফিচার তৈরি করে',
  },
  {
    name: 'embedding_model.onnx',
    category: 'OpenWakeWord Core',
    path: '/models/openwakeword/embedding_model.onnx',
    size: '1.29 MB',
    purpose: 'স্পেক্ট্রোগ্রাম থেকে ৯৬-ডাইমেনশন ভয়েস এম্বেডিং বের করে',
  },
  {
    name: 'hey_jarvis_v0.1.onnx',
    category: 'Wake Word Classifier',
    path: '/models/openwakeword/hey_jarvis_v0.1.onnx',
    size: '1.24 MB',
    purpose: '"Hey Jarvis" ওয়েক ওয়ার্ড ডিটেক্ট করে',
  },
  {
    name: 'hey_mycroft_v0.1.onnx',
    category: 'Wake Word Classifier',
    path: '/models/openwakeword/hey_mycroft_v0.1.onnx',
    size: '838 KB',
    purpose: '"Hey Mycroft" ওয়েক ওয়ার্ড ডিটেক্ট করে',
  },
  {
    name: 'alexa_v0.1.onnx',
    category: 'Wake Word Classifier',
    path: '/models/openwakeword/alexa_v0.1.onnx',
    size: '835 KB',
    purpose: '"Alexa" ওয়েক ওয়ার্ড ডিটেক্ট করে',
  },
  {
    name: 'silero_vad.onnx',
    category: 'Voice Activity Detection',
    path: '/models/vad/silero_vad.onnx',
    size: '2.15 MB',
    purpose: 'মানুষের কণ্ঠস্বর ও ব্যাকগ্রাউন্ড নয়েজ আলাদা করে',
  },
  {
    name: 'speech-commands (18w TF.js)',
    category: 'Custom Transfer Base',
    path: '/models/speech-commands/model.json',
    size: '5.7 MB',
    purpose: 'বাংলা ও ইংরেজি কাস্টম ওয়ার্ড ট্রেনিংয়ের বেস মডেল',
  },
  {
    name: 'openwakeword_local.py',
    category: 'Python Desktop Script',
    path: '/downloads/openwakeword_local.py',
    size: '1.6 KB',
    purpose: 'পিসি বা Raspberry Pi-তে এই মডেলগুলো চালানোর পাইথন কোড',
  },
];

export function DownloadedModelsTab() {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              সিস্টেমে ডাউনলোড করা মডেল ও ফাইলসমূহ
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              সব ওপেন-সোর্স মডেল, ONNX Runtime WebAssembly ও TensorFlow.js ওয়েট লোকাল প্রজেক্টে সংযুক্ত করা হয়েছে।
            </p>
          </div>
          <a
            href="/downloads/openwakeword_local.py"
            download="openwakeword_local.py"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileCode2 className="w-4 h-4" />
            <span>Python স্ক্রিপ্ট ডাউনলোড</span>
          </a>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4">ফাইলের নাম</th>
                <th className="py-3 px-4">ক্যাটাগরি</th>
                <th className="py-3 px-4">কাজ</th>
                <th className="py-3 px-4 text-right">সাইজ</th>
                <th className="py-3 pl-4 text-right">ডাউনলোড</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {DOWNLOADED_ARTIFACTS.map((item) => (
                <tr key={item.name} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 pr-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                    {item.name}
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{item.category}</td>
                  <td className="py-3 px-4 text-slate-600">{item.purpose}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                    {item.size}
                  </td>
                  <td className="py-3 pl-4 text-right whitespace-nowrap">
                    <a
                      href={item.path}
                      download={item.name}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>সেভ</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start gap-3">
          <FolderCheck className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
          <div className="space-y-2 text-sm text-slate-600">
            <h3 className="font-semibold text-slate-900">লোকাল পিসি বা Raspberry Pi-তে Python দিয়ে চালানোর নিয়ম</h3>
            <p>
              উপরের <span className="font-mono-tabular text-slate-800">openwakeword_local.py</span> এবং <span className="font-mono-tabular text-slate-800">.onnx</span> মডেলগুলো ডাউনলোড করে একই ফোল্ডারে রাখুন, তারপর টার্মিনালে নিচের কমান্ড চালান:
            </p>
            <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono-tabular overflow-x-auto">
              pip install openwakeword pyaudio numpy onnxruntime{'\n'}
              python openwakeword_local.py
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
