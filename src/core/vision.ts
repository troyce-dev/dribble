import { FilesetResolver, PoseLandmarker, ObjectDetector } from '@mediapipe/tasks-vision';
import type { Ball, Pt } from './types';

const base = import.meta.env.BASE_URL;

export interface Detections { pose: Pt[] | null; balls: Ball[] }

/** On-device computer vision: BlazePose for the body, EfficientDet for the basketball. */
export class Vision {
  pose!: PoseLandmarker;
  detector: ObjectDetector | null = null;
  private lastTs = 0;
  delegate: 'GPU' | 'CPU' = 'GPU';

  static async create(withBall: boolean, onProgress?: (msg: string) => void): Promise<Vision> {
    const v = new Vision();
    onProgress?.('Loading vision engine…');
    const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
    const make = async (delegate: 'GPU' | 'CPU') => {
      onProgress?.('Loading body-tracking model…');
      v.pose = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}models/pose_landmarker_lite.task`, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      if (withBall) {
        onProgress?.('Loading ball-tracking model…');
        v.detector = await ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${base}models/efficientdet_lite0.tflite`, delegate },
          runningMode: 'VIDEO',
          scoreThreshold: 0.2,
          maxResults: 4,
          categoryAllowlist: ['sports ball'],
        });
      }
      v.delegate = delegate;
    };
    try { await make('GPU'); } catch (e) { console.warn('GPU delegate failed, using CPU', e); await make('CPU'); }
    return v;
  }

  private ts(t: number) { this.lastTs = Math.max(this.lastTs + 1, Math.round(t)); return this.lastTs; }

  /** Runs pose (+ optionally ball) detection. Coordinates normalized to the source frame. */
  detect(src: HTMLVideoElement | HTMLCanvasElement, t: number, ball: boolean): Detections {
    const w = (src as HTMLVideoElement).videoWidth || (src as HTMLCanvasElement).width;
    const h = (src as HTMLVideoElement).videoHeight || (src as HTMLCanvasElement).height;
    const res = this.pose.detectForVideo(src, this.ts(t));
    const lm = res.landmarks?.[0];
    const pose = lm ? lm.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) : null;
    const balls = ball ? this.detectBalls(src, t, w, h) : [];
    return { pose, balls };
  }

  /** Ball detection on any image; returns normalized coordinates relative to that image. */
  detectBalls(src: HTMLVideoElement | HTMLCanvasElement, t: number, w: number, h: number): Ball[] {
    if (!this.detector) return [];
    const r = this.detector.detectForVideo(src, this.ts(t));
    return r.detections.filter((d) => d.boundingBox).map((d) => {
      const b = d.boundingBox!;
      return {
        x: (b.originX + b.width / 2) / w,
        y: (b.originY + b.height / 2) / h,
        r: (b.width + b.height) / 4 / Math.max(w, h),
        score: d.categories[0]?.score ?? 0,
      };
    });
  }

  close() { this.pose?.close(); this.detector?.close(); }
}
