// FaceLandmarker wrapper for prop placement.
//
// Tracking is best-effort by design: if the model fails to load (offline,
// blocked CDN, old device), the booth keeps working without filters and
// the picker says so. One tracker serves both slots; detection runs on
// the render loop's cadence, throttled, and never blocks capture: at the
// shutter we reuse the freshest pose per slot.
//
// Timestamps: VIDEO mode needs strictly increasing values per detector
// instance. Segmentation and face tracking are separate graphs, so each
// keeps its own clock (faceClock here, segClock in room.js).

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export async function createFaceTracker({ preferGpu = true } = {}) {
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: FACE_MODEL, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrices: false
  });
  if (preferGpu) {
    try {
      return await FaceLandmarker.createFromOptions(vision, options('GPU'));
    } catch (err) {
      console.warn('GPU face tracker failed, falling back to CPU:', err?.message);
    }
  }
  return FaceLandmarker.createFromOptions(vision, options('CPU'));
}

// Pure result shaping, exported for tests: first face's landmarks or null.
export function firstFaceLandmarks(result) {
  const faces = result?.faceLandmarks;
  if (!Array.isArray(faces) || faces.length === 0) return null;
  const first = faces[0];
  return Array.isArray(first) && first.length > 4 ? first : null;
}
