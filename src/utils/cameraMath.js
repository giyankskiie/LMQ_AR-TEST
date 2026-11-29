import * as THREE from 'three';

/**
 * Computes the Three.js PerspectiveCamera parameters matching MediaPipe's
 * virtual camera frustum (base vertical FOV = 63.0 degrees) when displayed
 * inside a container with CSS `object-fit: cover`.
 *
 * @param {number} containerWidth
 * @param {number} containerHeight
 * @param {number} videoWidth
 * @param {number} videoHeight
 * @param {number} baseFovDegrees - default 63.0 deg from MediaPipe Face Geometry
 * @returns {{ fov: number, aspect: number }}
 */
export function calculateCameraParameters(
  containerWidth,
  containerHeight,
  videoWidth = 1280,
  videoHeight = 720,
  baseFovDegrees = 63.0
) {
  if (!containerWidth || !containerHeight || !videoWidth || !videoHeight) {
    return { fov: baseFovDegrees, aspect: 1 };
  }

  const containerAspect = containerWidth / containerHeight;
  const videoAspect = videoWidth / videoHeight;

  let fov = baseFovDegrees;

  // When container is wider than video (containerAspect > videoAspect):
  // Video fills container width; top and bottom of video are cropped.
  // The visible vertical FOV is smaller than the full video's FOV.
  if (containerAspect > videoAspect) {
    const displayedVideoHeight = containerWidth / videoAspect;
    const verticalCropScale = containerHeight / displayedVideoHeight;
    const halfBaseRad = THREE.MathUtils.degToRad(baseFovDegrees * 0.5);
    fov = 2.0 * Math.atan(verticalCropScale * Math.tan(halfBaseRad)) * (180.0 / Math.PI);
  }
  // When container is taller than video (containerAspect <= videoAspect):
  // Video fills container height; left and right sides of video are cropped.
  // The full height of the video is displayed, so vertical FOV remains exactly baseFovDegrees!

  return {
    fov,
    aspect: containerAspect
  };
}
