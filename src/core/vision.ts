import { FilesetResolver, PoseLandmarker, ObjectDetector } from '@mediapipe/tasks-vision';
import type { Ball, Pt } from './types';

const base = import.meta.env.BASE_URL;

export interface Detections { pose: Pt[] | null; poses?: Pt[][]; balls: Ball[] }

/** On-device computer vision: BlazePose for the body, EfficientDet for the basketball. */
export class Vision {
  pose!: PoseLandmarker;
  detector: ObjectDetector | null = null;
  private lastTs = 0;
  delegate: 'GPU' | 'CPU' = 'GPU';

  numPoses = 1;

  static async create(withBall: boolean, onProgress?: (msg: string) => void, numPoses = 1): Promise<Vision> {
    const v = new Vision();
    onProgress?.('Loading vision engine…');
    const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
    const make = async (delegate: 'GPU' | 'CPU') => {
      onProgress?.('Loading body-tracking model…');
      v.pose = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}models/pose_landmarker_lite.task`, delegate },
        runningMode: 'VIDEO',
        numPoses,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      if (withBall) {
        onProgress?.('Loading ball-tracking model…');
        v.detector = await ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${base}models/efficientdet_lite0.tflite`, delegate },
          runningMode: 'VIDEO',
          scoreThreshold: 0.1, // detectBalls() filters further
          maxResults: 4,
          categoryAllowlist: ['sports ball'],
        });
      }
      v.delegate = delegate;
      v.numPoses = numPoses;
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
    const poses = (res.landmarks ?? []).map((lm) => lm.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })));
    const balls = ball ? this.detectBalls(src, t, w, h) : [];
    return { pose: poses[0] ?? null, poses, balls };
  }

  /** Ball detection on any image; returns normalized coordinates relative to that image. */
  detectBalls(src: HTMLVideoElement | HTMLCanvasElement, t: number, w: number, h: number, min = 0.2): Ball[] {
    if (!this.detector) return [];
    const r = this.detector.detectForVideo(src, this.ts(t));
    return r.detections.filter((d) => d.boundingBox && (d.categories[0]?.score ?? 0) >= min).map((d) => {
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
