import { BlobSource, EncodedPacketSink, Input, MP4, QTFF, VideoSampleSink, WEBM } from 'mediabunny';

/** Videoyu kare kare okur: kareler ekran kartının çözücüsünden (WebCodecs) gelir, ekrana oynatılmaz. */
export type VideoSource = {
  /** işleme boyutu (video 1080 satırdan büyükse küçültülür) */
  readonly w: number;
  readonly h: number;
  readonly count: number;
  readonly fps: number;
  /** Verilen sıradaki kareler (artan sırada). Kare, sonraki isteğe dek geçerlidir; kapatmak gerekmez. */
  frames(list: readonly number[]): AsyncGenerator<{ i: number; frame: VideoFrame }>;
  close(): void;
};

const MAX_H = 1080;
/** bundan uzun video yanlış dosyadır (Canva hareket videoları ~15 sn) */
const MAX_SEC = 90;
const MIN_FRAMES = 10;

export async function openVideo(file: Blob): Promise<VideoSource> {
  if (typeof VideoDecoder !== 'function')
    throw new Error('Bu tarayıcı videoyu kare kare okuyamıyor: Chrome ya da Edge ile aç.');
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) throw new Error('Bu dosyada görüntü yok ya da dosya bozuk: Canva’dan MP4 olarak indir.');
    if (!(await track.canDecode()))
      throw new Error(`Bu videonun biçimi (${track.codec ?? 'bilinmeyen'}) çözülemiyor: Canva’dan MP4 olarak indir.`);
    const at: number[] = [];
    for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true }))
      at.push(p.timestamp);
    at.sort((a, b) => a - b);
    const first = at[0];
    const last = at.at(-1);
    if (first === undefined || last === undefined || at.length < MIN_FRAMES)
      throw new Error(`Video çok kısa (${at.length} kare): en az yarım saniyelik bir hareket olmalı.`);
    if (last - first > MAX_SEC)
      throw new Error(`Video çok uzun (${Math.round(last - first)} sn): en çok ${MAX_SEC} sn.`);
    const k = Math.min(1, MAX_H / track.displayHeight);
    const sink = new VideoSampleSink(track, { hardwareAcceleration: 'no-preference' });
    return {
      w: Math.round(track.displayWidth * k),
      h: Math.round(track.displayHeight * k),
      count: at.length,
      fps: at.length > 1 ? (at.length - 1) / (last - first) : 24,
      async *frames(list) {
        let n = 0;
        // damga ile kare arası yuvarlama payı: karenin başından biraz sonrası istenir
        const times = list.map((i) => (at[i] ?? last) + 1e-4);
        for await (const s of sink.samplesAtTimestamps(times)) {
          const i = list[n++] as number;
          if (!s) continue;
          const frame = s.toVideoFrame();
          s.close();
          try {
            yield { i, frame };
          } finally {
            frame.close();
          }
        }
      },
      close: () => input.dispose(),
    };
  } catch (err) {
    input.dispose();
    throw err;
  }
}
