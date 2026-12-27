import {
  Minimize2, RefreshCw, Music2, Clapperboard, Images, Scaling, Combine, SplitSquareHorizontal, AudioLines, Camera, Gauge, EyeOff, Info,
  ImageDown, FileImage, Maximize2, LayoutGrid, Eraser, FileType2, Sparkles, Wand2, MonitorUp,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Page from '../components/Page';
import { useNav } from '../store/app';
import { useT } from '../i18n';

export const TOOLS: { id: string; name: string; icon: LucideIcon; group: 'Video' | 'Photo' | 'Enhance' }[] = [
  { id: 'video-compress', name: 'Video Compressor', icon: Minimize2, group: 'Video' },
  { id: 'video-convert', name: 'Video Converter', icon: RefreshCw, group: 'Video' },
  { id: 'video-to-audio', name: 'Video to Audio (WAV)', icon: Music2, group: 'Video' },
  { id: 'video-to-gif', name: 'Video to GIF', icon: Clapperboard, group: 'Video' },
  { id: 'image-to-video', name: 'Image to Video', icon: Images, group: 'Video' },
  { id: 'video-resize', name: 'Video Resizer', icon: Scaling, group: 'Video' },
  { id: 'video-merge', name: 'Video Merger', icon: Combine, group: 'Video' },
  { id: 'video-split', name: 'Video Splitter', icon: SplitSquareHorizontal, group: 'Video' },
  { id: 'audio-cut', name: 'Audio Cutter', icon: AudioLines, group: 'Video' },
  { id: 'frame-extract', name: 'Frame Extractor', icon: Camera, group: 'Video' },
  { id: 'video-speed', name: 'Video Speed Changer', icon: Gauge, group: 'Video' },
  { id: 'video-blur', name: 'Video Blur Editor', icon: EyeOff, group: 'Video' },
  { id: 'video-meta', name: 'Video Metadata Viewer', icon: Info, group: 'Video' },
  { id: 'photo-compress', name: 'Photo Compressor', icon: ImageDown, group: 'Photo' },
  { id: 'photo-convert', name: 'Photo Converter', icon: FileImage, group: 'Photo' },
  { id: 'photo-resize', name: 'Photo Resizer', icon: Maximize2, group: 'Photo' },
  { id: 'collage', name: 'Photo Collage Maker', icon: LayoutGrid, group: 'Photo' },
  { id: 'bg-remove', name: 'Background Remover', icon: Eraser, group: 'Photo' },
  { id: 'image-to-png', name: 'Image to PNG', icon: FileType2, group: 'Photo' },
  { id: 'heic-to-jpg', name: 'HEIC to JPG', icon: FileType2, group: 'Photo' },
  { id: 'jpg-to-png', name: 'JPG to PNG', icon: FileType2, group: 'Photo' },
  { id: 'photo-enhance', name: 'Photo Quality Enhancer', icon: Sparkles, group: 'Enhance' },
  { id: 'video-enhance', name: 'Video Quality Enhancer', icon: Wand2, group: 'Enhance' },
  { id: 'upscale-4k', name: '4K Upscaler', icon: MonitorUp, group: 'Enhance' },
];

export default function Toolbox() {
  const go = useNav((s) => s.go);
  const tt = useT();
  return (
    <Page title={tt('Editing Toolbox')}>
      {(['Video', 'Photo', 'Enhance'] as const).map((g) => (
        <section key={g} className="mb-5">
          <h2 className="text-base font-extrabold mb-3">{tt(g === 'Enhance' ? '✨ Quality enhancement' : g === 'Video' ? '🎬 Video tools' : '🖼️ Photo tools')}</h2>
          <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-x-2 gap-y-4">
            {TOOLS.filter((t) => t.group === g).map((t) => (
              <button key={t.id} onClick={() => go({ name: 'tool', tool: t.id })} className="flex flex-col items-center gap-1.5 text-center active:scale-95 transition">
                <span className="icon-tile w-14 h-14"><t.icon size={24} className="text-turq" /></span><span className="text-[10.5px] leading-tight text-white/85">{tt(t.name)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="text-[11px] text-white/40">{tt('Everything runs on your device. Nothing is uploaded.')}</p>
    </Page>
  );
}
