import { ImageSegmenter, FilesetResolver } from '@mediapipe/tasks-vision';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const SELFIE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export async function createSegmenter() {
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  return ImageSegmenter.createFromOptions(vision, {
    baseOptions: { modelAssetPath: SELFIE_MODEL },
    runningMode: 'VIDEO',
    outputCategoryMask: false,
    outputConfidenceMasks: true
  });
}

// Returns the person-confidence mask from a segmenter result as
// { data: Float32Array, width, height }. The selfie model may emit one or
// two confidence masks; when there are two (background + person), the person
// is the sparser one — people rarely fill most of the frame.
export function extractPersonMask(result) {
  const masks = result.confidenceMasks;
  if (!masks || masks.length === 0) return null;

  let mask = masks[0];
  if (masks.length > 1) {
    let bestMean = Infinity;
    for (const candidate of masks) {
      const data = candidate.getAsFloat32Array();
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const mean = sum / data.length;
      if (mean < bestMean) {
        bestMean = mean;
        mask = candidate;
      }
    }
  }

  const data = mask.getAsFloat32Array();
  return { data, width: mask.width, height: mask.height };
}
