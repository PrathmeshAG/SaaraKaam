/**
 * Small face detector (face-api 1.7.15, MIT) served as a static file from /vendor, so it is not part of the app or server bundle.
 * It is fetched only when the selfie camera opens and runs on the phone; no photo leaves the phone for this check.
 */
export type FaceBox = { x: number; y: number; width: number; height: number };
type FaceApi = {
  tf: { ready(): Promise<void> };
  nets: { tinyFaceDetector: { loadFromUri(uri: string): Promise<void> } };
  TinyFaceDetectorOptions: new (options: { inputSize: number; scoreThreshold: number }) => unknown;
  detectAllFaces(source: HTMLCanvasElement | HTMLVideoElement, options: unknown): PromiseLike<{ box: FaceBox }[]>;
};

const LIBRARY_URL = "/vendor/face-api-1.7.15.esm.js";
const MODEL_URL = "/models/face";
let loading: Promise<FaceApi | null> | null = null;

export function loadFaceDetector(): Promise<FaceApi | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  loading ??= (async () => {
    try {
      const faceapi = (await import(/* @vite-ignore */ LIBRARY_URL)) as FaceApi;
      await faceapi.tf.ready();
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
      return faceapi;
    } catch {
      loading = null; // let a later attempt try again
      return null;
    }
  })();
  return loading;
}

/** The biggest face found, or null when there is none. `undefined` means the detector could not be loaded. */
export async function findFace(source: HTMLCanvasElement | HTMLVideoElement): Promise<FaceBox | null | undefined> {
  const faceapi = await loadFaceDetector();
  if (!faceapi) return undefined;
  const found = await faceapi.detectAllFaces(source, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }));
  if (!found.length) return null;
  const best = found.reduce((a, b) => (b.box.width * b.box.height > a.box.width * a.box.height ? b : a));
  return { x: best.box.x, y: best.box.y, width: best.box.width, height: best.box.height };
}
