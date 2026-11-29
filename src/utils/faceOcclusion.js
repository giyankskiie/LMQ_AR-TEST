import * as THREE from 'three';
import { OneEuroFilterVec3 } from './oneEuroFilter.js';

const CANONICAL_VERTEX_COUNT = 468;
const CANONICAL_TRIANGLE_COUNT = 898;

// Keep all 468 landmarks for tracking and extend the depth mask across the
// full canonical forehead region. The canonical face model reaches Y=8.261778;
// this restores the upper-forehead triangles that were previously cut off near
// the eyebrows. It approaches the estimated hairline, but does not invent a
// scalp/skull silhouette beyond the landmarks MediaPipe actually provides.
const OCCLUSION_MAX_CANONICAL_Y = 9.3;

export class FaceOcclusionManager {
  constructor() {
    this.mesh = null;
    this.geometry = null;
    this.canonicalVertices = [];
    this.positions = null;
    this.stagedPositions = null;
    this.vertexFilters = [];
    this.isReady = false;
    this.debugMode = false;

    this.canonicalPoint = new THREE.Vector3();
    this.runtimePoint = new THREE.Vector3();
    this.cameraPoint = new THREE.Vector3();
    this.worldToAnchor = new THREE.Matrix4();
  }

  /**
   * Loads the canonical 468-vertex / 898-triangle topology. Runtime vertices
   * are updated from MediaPipe landmarks in the same metric camera space as
   * the hairstyle pose.
   */
  async initialize(objUrl = '/models/canonical_face_model.obj') {
    try {
      const response = await fetch(objUrl);
      if (!response.ok) {
        throw new Error(`Failed to load ${objUrl}: HTTP ${response.status}`);
      }

      const objText = await response.text();
      const rawVertices = [];
      const rawFaces = [];

      for (const line of objText.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed.startsWith('v ')) {
          const vertex = trimmed.slice(2).trim().split(/\s+/).map(Number).slice(0, 3);
          if (vertex.length === 3 && vertex.every(Number.isFinite)) {
            rawVertices.push(vertex);
          }
        } else if (trimmed.startsWith('f ')) {
          const face = trimmed
            .slice(2)
            .trim()
            .split(/\s+/)
            .map((part) => Number(part.split('/')[0]) - 1);

          if (face.length === 3 && face.every(Number.isInteger)) {
            rawFaces.push(face);
          }
        }
      }

      if (rawVertices.length !== CANONICAL_VERTEX_COUNT) {
        throw new Error(
          `Expected ${CANONICAL_VERTEX_COUNT} canonical vertices, received ${rawVertices.length}`
        );
      }
      if (rawFaces.length !== CANONICAL_TRIANGLE_COUNT) {
        throw new Error(
          `Expected ${CANONICAL_TRIANGLE_COUNT} canonical triangles, received ${rawFaces.length}`
        );
      }
      if (rawFaces.some((face) => face.some((index) => index < 0 || index >= rawVertices.length))) {
        throw new Error('Canonical face topology contains an out-of-range vertex index');
      }

      this.canonicalVertices = rawVertices;

      // Keep the complete landmark array for live tracking and include the
      // canonical model's full forehead region in the occlusion surface.
      // Selecting triangles by centroid preserves the original MediaPipe
      // topology and avoids renumbering or deleting any landmark vertices.
      const occlusionFaces = rawFaces.filter((face) => {
        const centroidY = (
          rawVertices[face[0]][1] +
          rawVertices[face[1]][1] +
          rawVertices[face[2]][1]
        ) / 3;
        return centroidY <= OCCLUSION_MAX_CANONICAL_Y;
      });

      if (occlusionFaces.length === 0) {
        throw new Error('No triangles remain in the selected face occlusion region');
      }

      this.positions = new Float32Array(CANONICAL_VERTEX_COUNT * 3);
      this.stagedPositions = new Float32Array(CANONICAL_VERTEX_COUNT * 3);
      this.vertexFilters = Array.from(
        { length: CANONICAL_VERTEX_COUNT },
        () => new OneEuroFilterVec3(60, 1.0, 0.008, 1.0)
      );
      for (let i = 0; i < CANONICAL_VERTEX_COUNT; i++) {
        this.stagedPositions.set(rawVertices[i], i * 3);
      }
      this.positions.set(this.stagedPositions);

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
      geometry.setIndex(occlusionFaces.flat());

      // This mesh writes depth only. It uses the supplied face topology as-is;
      // no synthetic skull cap is added, which avoids an invented silhouette.
      const material = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        colorWrite: false,
        depthWrite: true,
        depthTest: true,
        depthFunc: THREE.LessEqualDepth,
        side: THREE.DoubleSide,
        transparent: false,
        opacity: 1,
        toneMapped: false
      });

      this.geometry = geometry;
      this.mesh = new THREE.Mesh(geometry, material);
      this.mesh.name = 'FaceOcclusionDepthMask';
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = -1;
      this.mesh.onBeforeRender = () => {
        // This mesh is a depth mask only. Never allow it to draw face color.
        this.mesh.material.colorWrite = false;
        this.mesh.material.depthWrite = true;
        this.mesh.material.depthTest = true;
        this.mesh.material.depthFunc = THREE.LessEqualDepth;
        this.mesh.material.wireframe = false;
        this.mesh.material.transparent = false;
        this.mesh.material.opacity = 1;
      };
      this.isReady = true;

      console.log(
        `Face occlusion initialized: ${CANONICAL_VERTEX_COUNT} tracking vertices, ${occlusionFaces.length} occlusion triangles (forehead limit Y=${OCCLUSION_MAX_CANONICAL_Y}).`
      );
      return this.mesh;
    } catch (error) {
      console.error('Failed to initialize FaceOcclusionManager:', error);
      this.isReady = false;
      throw error;
    }
  }

  /**
   * Maps each normalized MediaPipe landmark ID to the matching canonical OBJ
   * vertex. X/Y are projected through MediaPipe's virtual camera frustum; Z is
   * taken from the transformed canonical vertex because landmark Z is relative,
   * not an absolute metric camera-space depth.
   */
  updateFromLandmarks({
    landmarks,
    poseMatrix,
    anchorWorldMatrix,
    verticalFovDegrees = 63,
    sourceAspect = 16 / 9,
    timestamp
  }) {
    if (
      !this.isReady ||
      !Array.isArray(landmarks) ||
      landmarks.length !== CANONICAL_VERTEX_COUNT ||
      !poseMatrix ||
      !anchorWorldMatrix ||
      !Number.isFinite(sourceAspect) ||
      sourceAspect <= 0
    ) {
      return false;
    }

    this.worldToAnchor.copy(anchorWorldMatrix);
    if (Math.abs(this.worldToAnchor.determinant()) < 1e-8) return false;
    this.worldToAnchor.invert();

    const tanHalfVerticalFov = Math.tan(THREE.MathUtils.degToRad(verticalFovDegrees) / 2);
    if (!Number.isFinite(tanHalfVerticalFov) || tanHalfVerticalFov <= 0) return false;

    for (let i = 0; i < CANONICAL_VERTEX_COUNT; i++) {
      const landmark = landmarks[i];
      if (!Number.isFinite(landmark?.x) || !Number.isFinite(landmark?.y)) return false;

      this.canonicalPoint.fromArray(this.canonicalVertices[i]);
      this.runtimePoint.copy(this.canonicalPoint).applyMatrix4(poseMatrix);

      const depth = -this.runtimePoint.z;
      if (!Number.isFinite(depth) || depth <= 0) return false;

      const halfHeight = depth * tanHalfVerticalFov;
      const halfWidth = halfHeight * sourceAspect;
      this.cameraPoint.set(
        (landmark.x * 2 - 1) * halfWidth,
        (1 - landmark.y * 2) * halfHeight,
        this.runtimePoint.z
      );
      const filteredPoint = this.vertexFilters[i].filter(this.cameraPoint, timestamp);
      this.cameraPoint.set(filteredPoint.x, filteredPoint.y, filteredPoint.z);
      this.cameraPoint.applyMatrix4(this.worldToAnchor);
      const offset = i * 3;
      this.stagedPositions[offset] = this.cameraPoint.x;
      this.stagedPositions[offset + 1] = this.cameraPoint.y;
      this.stagedPositions[offset + 2] = this.cameraPoint.z;
    }

    this.positions.set(this.stagedPositions);
    this.geometry.getAttribute('position').needsUpdate = true;
    return true;
  }

  resetToCanonical() {
    if (!this.isReady || !this.positions) return;
    this.resetFilters();
    for (let i = 0; i < CANONICAL_VERTEX_COUNT; i++) {
      this.stagedPositions.set(this.canonicalVertices[i], i * 3);
    }
    this.positions.set(this.stagedPositions);
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  resetFilters() {
    for (const filter of this.vertexFilters) filter.reset();
  }

  toggleDebugView() {
    // Visible debug rendering is intentionally disabled. The occlusion mesh
    // must remain invisible while continuing to write depth.
    if (this.mesh) {
      this.mesh.material.colorWrite = false;
      this.mesh.material.depthWrite = true;
      this.mesh.material.depthTest = true;
      this.mesh.material.wireframe = false;
      this.mesh.material.transparent = false;
      this.mesh.material.opacity = 1;
    }
    this.debugMode = false;
    return false;
  }
}