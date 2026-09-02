// Proximity check: how much of the frame does a person fill, vertically?
// A person whose cutout stretches from (near) the top edge to the bottom
// edge is standing too close to the camera for a good photobooth shot.

export const PROXIMITY_THRESHOLD = 0.8;

const CONFIDENCE_FLOOR = 0.5;
const MIN_PERSON_ROWS = 4;

// maskData: Float32Array person-confidence values, row-major, width*height.
// Returns { ratio, isClose } where ratio is person-height / frame-height.
// ratio is 0 when no confident person rows are found (nothing to measure).
export function computeProximity(maskData, maskHeight) {
  const len = maskData.length;
  if (!maskHeight || len === 0 || len % maskHeight !== 0) {
    return { ratio: 0, isClose: false };
  }

  const rowLen = len / maskHeight;
  let top = -1;
  let bottom = -1;

  for (let row = 0; row < maskHeight; row++) {
    const start = row * rowLen;
    let found = false;
    for (let i = start; i < start + rowLen; i++) {
      if (maskData[i] > CONFIDENCE_FLOOR) {
        found = true;
        break;
      }
    }
    if (found) {
      if (top === -1) top = row;
      bottom = row;
    }
  }

  if (top === -1 || bottom - top + 1 < MIN_PERSON_ROWS) {
    return { ratio: 0, isClose: false };
  }

  const ratio = (bottom - top + 1) / maskHeight;
  return { ratio, isClose: ratio > PROXIMITY_THRESHOLD };
}
