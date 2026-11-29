import './style.css';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

import { OneEuroFilterVec3, OneEuroFilterQuat } from './utils/oneEuroFilter.js';
import { calculateCameraParameters } from './utils/cameraMath.js';
import { FaceOcclusionManager } from './utils/faceOcclusion.js';
import { getUserProfile, setupOnboarding } from './onboarding.js';
import {
  HAIR_COLORS,
  DEFAULT_HAIR_COLOR_ID,
  HAIRSTYLES,
  DEFAULT_HAIRSTYLE_ID
} from './config/hairstyles.js';

const CANONICAL_FACE_MODEL_PATH = '/models/canonical_face_model.obj';
const CANONICAL_FACE_VERTEX_COUNT = 468;
let canonicalFaceAlignmentPromise = null;

async function getCanonicalFaceAlignment() {
  if (!canonicalFaceAlignmentPromise) {
    canonicalFaceAlignmentPromise = (async () => {
      const response = await fetch(CANONICAL_FACE_MODEL_PATH);
      if (!response.ok) {
        throw new Error(
          `Failed to load ${CANONICAL_FACE_MODEL_PATH}: HTTP ${response.status}`
        );
      }

      const objText = await response.text();
      const bounds = new THREE.Box3();
      const vertices = [];
      let vertexCount = 0;

      for (const line of objText.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('v ')) continue;

        const coordinates = trimmed.slice(2).trim().split(/\s+/).map(Number).slice(0, 3);
        if (coordinates.length !== 3 || !coordinates.every(Number.isFinite)) continue;

        const vertex = new THREE.Vector3(...coordinates);
        bounds.expandByPoint(vertex);
        vertices.push(vertex);
        vertexCount += 1;
      }

      if (vertexCount !== CANONICAL_FACE_VERTEX_COUNT || bounds.isEmpty()) {
        throw new Error(
          `Invalid canonical face model: expected ${CANONICAL_FACE_VERTEX_COUNT} vertices, received ${vertexCount}`
        );
      }

      const faceCenterX = (bounds.min.x + bounds.max.x) * 0.5;
      const centerlineWidth = bounds.getSize(new THREE.Vector3()).x * 0.12;
      const nose = vertices
        .filter((vertex) => Math.abs(vertex.x - faceCenterX) <= centerlineWidth)
        .reduce((frontmost, vertex) => !frontmost || vertex.z > frontmost.z ? vertex : frontmost, null);

      if (!nose) throw new Error('Could not find the canonical face nose anchor');

      return { bounds, nose };
    })().catch((error) => {
      canonicalFaceAlignmentPromise = null;
      throw error;
    });
  }

  return canonicalFaceAlignmentPromise;
}

function findFrontCenterPoint(object, centerX, halfWidth) {
  let frontmostPoint = null;
  const vertex = new THREE.Vector3();

  object.traverse((node) => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return;

    const position = node.geometry.attributes.position;
    for (let index = 0; index < position.count; index += 1) {
      // getVertexPosition includes the GLB's active morph-target weights.
      node.getVertexPosition(index, vertex);
      vertex.applyMatrix4(node.matrixWorld);
      if (Math.abs(vertex.x - centerX) > halfWidth) continue;
      if (!frontmostPoint || vertex.z > frontmostPoint.z) {
        frontmostPoint = vertex.clone();
      }
    }
  });

  if (!frontmostPoint) throw new Error(`Could not find a centerline face point in ${object.name || 'model'}`);
  return frontmostPoint;
}

function isInSubtree(object, ancestor) {
  for (let current = object; current; current = current.parent) {
    if (current === ancestor) return true;
  }
  return false;
}

function collectNodesOutsideSubtree(sceneRoot, excludedRoot) {
  const nodes = [];

  const visit = (node) => {
    if (node === excludedRoot) return;

    if (isInSubtree(excludedRoot, node)) {
      for (const child of [...node.children]) visit(child);
      return;
    }

    nodes.push(node);
  };

  for (const child of [...sceneRoot.children]) visit(child);
  return nodes;
}


// ==========================================
// 1. DOM ELEMENTS
// ==========================================

const video = document.querySelector('#webcam');
const container = document.querySelector('#three-container');
const status = document.querySelector('#status');
const message = document.querySelector('#message');
const startButton = document.querySelector('#start-camera');
const onboardingRoot = document.querySelector('#onboarding');
const studioApp = document.querySelector('#studio-app');

const scaleSlider = document.querySelector('#scale');
const horizontalSlider = document.querySelector('#horizontal');
const verticalSlider = document.querySelector('#vertical');
const depthSlider = document.querySelector('#depth');
const rotationSlider = document.querySelector('#rotation');
const toggleDebugButton = document.querySelector('#toggle-debug');
const catalogElement = document.querySelector('#hair-catalog');
const catalogViewsElement = document.querySelector('#catalog-views');
const catalogCountElement = document.querySelector('#catalog-count');
const catalogContextElement = document.querySelector('#catalog-recommendation-context');
const faceShapeFilterElement = document.querySelector('#filter-face-shape');
const hairLengthFilterElement = document.querySelector('#filter-hair-length');
const hairTextureFilterElement = document.querySelector('#filter-hair-texture');
const hairColorOptionsElement = document.querySelector('#hair-color-options');
const hairColorNameElement = document.querySelector('#hair-color-selected-name');

// ==========================================
// 2. THREE.JS SCENE SETUP
// ==========================================
// Native units: Centimeters (1 unit = 1 cm) to match MediaPipe metric coordinates
// and canonical face model dimensions directly.

const scene = new THREE.Scene();

// Camera is at origin (0, 0, 0) looking down -Z
const camera = new THREE.PerspectiveCamera(63.0, 1.0, 1.0, 1000.0);
camera.position.set(0, 0, 0);

const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true,
  powerPreference: 'high-performance'
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

container.appendChild(renderer.domElement);

// Lighting suited for salon try-on
const ambientLight = new THREE.AmbientLight(0xffffff, 1.6);
scene.add(ambientLight);

const mainLight = new THREE.DirectionalLight(0xfff5ee, 2.0);
mainLight.position.set(25, 45, 40);
scene.add(mainLight);

const fillLight = new THREE.DirectionalLight(0xe8f0ff, 1.2);
fillLight.position.set(-25, 30, 35);
scene.add(fillLight);

// Head Anchor Group:
// Positioned and oriented directly by MediaPipe's facial transformation matrix.
// Both the face occlusion mesh and the hairstyle model live inside this group,
// guaranteeing they remain in absolute lockstep in 3D metric space.
const headAnchor = new THREE.Group();
headAnchor.name = 'HeadAnchor';
headAnchor.visible = false;
scene.add(headAnchor);

// Hairstyle model container inside headAnchor
const hairContainer = new THREE.Group();
hairContainer.name = 'HairstyleContainer';
headAnchor.add(hairContainer);

// ==========================================
// 3. TRACKING & FILTERING STATE
// ==========================================

let faceLandmarker = null;
const faceOcclusion = new FaceOcclusionManager();

let currentHairstyleConfig = HAIRSTYLES[DEFAULT_HAIRSTYLE_ID];
let selectedHairColor = HAIR_COLORS.find((color) => color.id === DEFAULT_HAIR_COLOR_ID) || HAIR_COLORS[0];
let hairModelScene = null;
let activeHairGroup = null;
let activeHairMaterials = new Set();
let activeScalpMaterials = new Set();
let isHairstyleLoading = false;
let catalogViewMode = 'recommended';
let selectedCatalogFaceShape = 'All';
let selectedCatalogLength = 'All';
let selectedCatalogTexture = 'All';
let recommendationFaceShape = getUserProfile()?.face_shape || '';

// MediaPipe's 4x4 matrix data is column-major by default and maps the canonical
// face into right-handed metric camera space (+Y up, camera looking down -Z),
// which matches this Three.js scene. No axis conversion is needed.
const rawPoseMatrix = new THREE.Matrix4();

const rawPosition = new THREE.Vector3();
const rawQuaternion = new THREE.Quaternion();
const rawScale = new THREE.Vector3();

// One Euro Filter instances for more responsive head tracking
const positionFilter = new OneEuroFilterVec3(60, 2.5, 0.08, 1.0);
const rotationFilter = new OneEuroFilterQuat(60, 3.0, 0.12, 1.0);
const scaleFilter = new OneEuroFilterVec3(60, 2.0, 0.04, 1.0);

// Filtered target pose
const targetPosition = new THREE.Vector3();
const targetQuaternion = new THREE.Quaternion();
const targetScale = new THREE.Vector3(1, 1, 1);

// User interactive offsets (from UI sliders)
let userScale = 1.0;
let userHorizontalOffset = 0.0; // cm
let userVerticalOffset = 0.0;   // cm
let userDepthOffset = 0.0;      // cm
let userRotationOffset = 0.0;   // radians

let trackingRunning = false;
let isProcessingFrame = false;
let lastVideoTimestamp = -1;
let faceDetected = false;
let faceConfidenceTimeout = null;

// ==========================================
// 4. HAIRSTYLE LOADING & SETUP
// ==========================================

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function cloneMaterial(material) {
  return material && typeof material.clone === 'function'
    ? material.clone()
    : material;
}

function cloneMaterialSet(material) {
  return Array.isArray(material)
    ? material.map(cloneMaterial)
    : cloneMaterial(material);
}

function eachMaterial(material, callback) {
  const materials = Array.isArray(material) ? material : [material];
  for (const item of materials) {
    if (item) callback(item);
  }
}

function applySelectedHairColor() {
  const materials = new Set([...activeHairMaterials, ...activeScalpMaterials]);
  for (const material of materials) {
    // Updating Color preserves each material's maps, roughness, transparency,
    // side, and other shader settings while tinting hair and scalp together.
    if (material.color?.isColor) material.color.set(selectedHairColor.hex);
  }

  if (hairColorNameElement) hairColorNameElement.textContent = selectedHairColor.name;
}

async function loadHairstyle(config) {
  if (!studioApp.hidden) status.textContent = `Loading ${config.name}...`;

  try {
    const gltf = await gltfLoader.loadAsync(config.modelPath);
    const modelScene = gltf.scene;
    modelScene.updateMatrixWorld(true);

    // Each hairstyle GLB contains its own Head Reference, Scalp, and hair.
    // Use its reference to align the complete assembly to MediaPipe's canonical face.
    const nodes = [];
    modelScene.traverse((node) => nodes.push(node));
    const referenceHead =
      modelScene.getObjectByName(config.referenceNodeName || 'Head_Reference') ||
      nodes.find((node) => /head.*reference|reference.*head/i.test(node.name || ''));
    const scalp =
      modelScene.getObjectByName(config.scalpNodeName || 'Scalp') ||
      nodes.find((node) => /scalp/i.test(node.name || ''));

    if (!referenceHead) throw new Error(`Head Reference node not found in ${config.modelPath}`);
    if (!scalp) throw new Error(`Scalp node not found in ${config.modelPath}`);

    const hairMaterials = new Set();
    const scalpMaterials = new Set();

    const referenceBounds = new THREE.Box3().setFromObject(referenceHead);
    const referenceSize = referenceBounds.getSize(new THREE.Vector3());
    const canonicalFaceAlignment = await getCanonicalFaceAlignment();
    const canonicalFaceBounds = canonicalFaceAlignment.bounds;
    const canonicalFaceSize = canonicalFaceBounds.getSize(new THREE.Vector3());
    if (referenceSize.x <= 0 || canonicalFaceSize.x <= 0) {
      throw new Error(`Could not calculate head dimensions for ${config.modelPath}`);
    }

    const referenceCenterX = (referenceBounds.min.x + referenceBounds.max.x) * 0.5;
    const referenceNose = findFrontCenterPoint(
      referenceHead,
      referenceCenterX,
      referenceSize.x * 0.12
    );

    referenceHead.visible = false;
    scalp.visible = true;
    const scalpMaterialConfig = config.scalpMaterial || { color: 0xc9957f, roughness: 0.85, metalness: 0 };
    const makeScalpMaterial = (sourceMaterial) => {
      const material = cloneMaterial(sourceMaterial) || new THREE.MeshStandardMaterial({
        color: selectedHairColor.hex,
        roughness: scalpMaterialConfig.roughness ?? 0.85,
        metalness: scalpMaterialConfig.metalness ?? 0,
        side: THREE.DoubleSide
      });

      if (material.color?.isColor) material.color.set(selectedHairColor.hex);
      if ('roughness' in material && scalpMaterialConfig.roughness != null) {
        material.roughness = scalpMaterialConfig.roughness;
      }
      if ('metalness' in material && scalpMaterialConfig.metalness != null) {
        material.metalness = scalpMaterialConfig.metalness;
      }
      material.side = THREE.DoubleSide;
      material.depthTest = true;
      // The scalp is a visible surface, but must not write depth over hair.
      // Some exported GLBs list the scalp after the hair, so its depth can
      // otherwise hide hairstyle meshes even when the hair is present.
      material.depthWrite = false;
      material.needsUpdate = true;
      scalpMaterials.add(material);
      return material;
    };

    scalp.traverse((child) => {
      if (!child.isMesh) return;
      child.material = Array.isArray(child.material)
        ? child.material.map(makeScalpMaterial)
        : makeScalpMaterial(child.material);
      child.castShadow = false;
      child.receiveShadow = false;
      child.renderOrder = 0;
    });

    // Keep the stable authored width fit, but register position from the
    // evaluated face geometry. The GLB's bounds include morph-target extremes,
    // so using their top/center for placement introduced a fixed Y/Z mismatch.
    const fitScale = canonicalFaceSize.x / referenceSize.x;
    const fitOffset = config.fitOffset || { x: 0, y: 0, z: 0 };
    const assembly = new THREE.Group();
    assembly.name = `${config.id || config.name}-HeadHairAssembly`;
    assembly.add(modelScene);
    assembly.scale.setScalar(fitScale);
    assembly.position.set(
      canonicalFaceAlignment.nose.x - referenceNose.x * fitScale + (fitOffset.x || 0),
      canonicalFaceAlignment.nose.y - referenceNose.y * fitScale + (fitOffset.y || 0),
      canonicalFaceAlignment.nose.z - referenceNose.z * fitScale + (fitOffset.z || 0)
    );

    const hasAuthoredMaterials = Boolean(gltf.parser.json.materials?.length);
    modelScene.traverse((child) => {
      if (!child.isMesh || isInSubtree(child, referenceHead) || isInSubtree(child, scalp)) return;
      child.castShadow = false;
      child.receiveShadow = false;
      // Render hair after the scalp; retain depth testing so the face
      // occlusion mask can still hide hair that should sit behind the face.
      child.visible = true;
      child.renderOrder = 1;
      if ((!hasAuthoredMaterials || config.forceDefaultMaterial) && child.material) {
        const materialConfig = config.defaultMaterial || {};
        const makeHairMaterial = () => new THREE.MeshStandardMaterial({
          color: selectedHairColor.hex,
          roughness: materialConfig.roughness ?? 0.65,
          metalness: materialConfig.metalness ?? 0.02,
          side: config.doubleSidedMaterial ? THREE.DoubleSide : THREE.FrontSide
        });
        child.material = Array.isArray(child.material)
          ? child.material.map(makeHairMaterial)
          : makeHairMaterial();
      } else {
        // Keep authored maps and material settings, but isolate each mesh's
        // material instance so recoloring cannot affect another GLB mesh.
        child.material = cloneMaterialSet(child.material);
      }
      eachMaterial(child.material, (material) => {
        hairMaterials.add(material);
        material.depthTest = true;
        material.depthWrite = true;
      });
    });

    if (activeHairGroup) hairContainer.remove(activeHairGroup);
    activeHairGroup = assembly;
    hairContainer.add(activeHairGroup);
    activeHairMaterials = hairMaterials;
    activeScalpMaterials = scalpMaterials;
    applySelectedHairColor();
    hairContainer.updateMatrixWorld(true);
    hairModelScene = activeHairGroup;
    updateUserTransform();

    if (!studioApp.hidden) status.textContent = `${config.name} loaded`;
    message.style.display = 'none';
    return hairModelScene;
  } catch (error) {
    console.error(`Failed to prepare hairstyle GLB ${config.modelPath}:`, error);
    if (!studioApp.hidden) status.textContent = 'Could not load hairstyle';
    message.textContent = `Could not load hairstyle: ${error.message || error}`;
    message.style.display = 'block';
    throw error;
  }
}

function updateUserTransform() {
  if (!hairModelScene) return;

  // Apply interactive user slider adjustments
  hairContainer.scale.setScalar(userScale);

  hairContainer.position.set(
    userHorizontalOffset,
    userVerticalOffset,
    userDepthOffset
  );

  hairContainer.rotation.z = userRotationOffset;
}

// ==========================================
// 5. HAIRSTYLE CATALOG
// ==========================================

function normalizeFaceShape(faceShape) {
  const normalized = String(faceShape || '').trim().toLowerCase();
  if (normalized.startsWith('oblong')) return 'oblong';
  return normalized;
}

function matchesFaceShape(style, faceShape) {
  const normalized = normalizeFaceShape(faceShape);
  return Boolean(normalized) && style.faceShapes?.some((shape) => normalizeFaceShape(shape) === normalized);
}

function isRecommendedStyle(style) {
  return matchesFaceShape(style, recommendationFaceShape);
}

function renderCatalogControls() {
  if (catalogViewsElement) {
    for (const button of catalogViewsElement.querySelectorAll('[data-view-mode]')) {
      const selected = button.dataset.viewMode === catalogViewMode;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  if (faceShapeFilterElement) faceShapeFilterElement.value = selectedCatalogFaceShape;
  if (hairLengthFilterElement) hairLengthFilterElement.value = selectedCatalogLength;
  if (hairTextureFilterElement) hairTextureFilterElement.value = selectedCatalogTexture;

  if (catalogContextElement) {
    if (catalogViewMode === 'all') {
      catalogContextElement.textContent = recommendationFaceShape
        ? `Showing all styles. Recommended for your ${recommendationFaceShape} face shape are marked.`
        : 'Showing all hairstyles in the catalog.';
    } else if (recommendationFaceShape) {
      catalogContextElement.textContent = `Recommendations based on your ${recommendationFaceShape} face shape.`;
    } else {
      catalogContextElement.textContent = 'Add a face shape to your profile to see personalized recommendations, or browse all hairstyles.';
    }
  }
}

function isLightHairColor(hex) {
  const value = hex.replace('#', '');
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255 > 0.58;
}

function updateHairColorSelection() {
  if (!hairColorOptionsElement) return;

  for (const button of hairColorOptionsElement.querySelectorAll('[data-hair-color-id]')) {
    const selected = button.dataset.hairColorId === selectedHairColor.id;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }

  if (hairColorNameElement) hairColorNameElement.textContent = selectedHairColor.name;
}

function renderHairColorOptions() {
  if (!hairColorOptionsElement) return;

  hairColorOptionsElement.innerHTML = HAIR_COLORS.map((color) => `
    <button
      class="hair-color-swatch"
      type="button"
      data-hair-color-id="${color.id}"
      data-light="${isLightHairColor(color.hex)}"
      style="--hair-color-swatch: ${color.hex}"
      aria-label="${color.name}"
      title="${color.name}"
      aria-pressed="false"
    ></button>
  `).join('');

  updateHairColorSelection();
}

function selectHairColor(colorId) {
  const color = HAIR_COLORS.find((item) => item.id === colorId);
  if (!color || color.id === selectedHairColor.id) return;

  selectedHairColor = color;
  updateHairColorSelection();
  // Recolor the current GLB's hair/scalp materials in place. No model,
  // renderer, camera, or MediaPipe objects are recreated.
  applySelectedHairColor();
}

function renderHairstyleCatalog() {
  const allHairstyles = Object.values(HAIRSTYLES);
  const hairstyles = allHairstyles.filter((style) => {
    if (catalogViewMode === 'recommended' && !isRecommendedStyle(style)) return false;
    if (selectedCatalogFaceShape !== 'All' && !matchesFaceShape(style, selectedCatalogFaceShape)) return false;
    if (selectedCatalogLength !== 'All' && style.length !== selectedCatalogLength) return false;
    if (selectedCatalogTexture !== 'All' && style.texture !== selectedCatalogTexture) return false;
    return true;
  });

  catalogCountElement.textContent = `${hairstyles.length} of ${allHairstyles.length} hairstyles`;

  if (hairstyles.length === 0) {
    const message = catalogViewMode === 'recommended' && !recommendationFaceShape
      ? 'Complete your profile to see recommendations, or switch to All Hairstyles.'
      : 'No hairstyles match these filters. Try changing a filter or switch to All Hairstyles.';
    catalogElement.innerHTML = `<p class="catalog-empty">${message}</p>`;
    return;
  }

  catalogElement.innerHTML = hairstyles.map((style) => {
    const selected = currentHairstyleConfig?.id === style.id;
    const recommended = isRecommendedStyle(style);
    const faceShapes = style.faceShapes.join(' · ');
    return `
      <button class="hair-card ${selected ? 'selected' : ''}" type="button" data-hairstyle-id="${style.id}" ${isHairstyleLoading ? 'disabled' : ''} aria-pressed="${selected}">
        <span class="hair-card-preview" aria-hidden="true">
          <img class="hair-reference-image" src="${style.referenceImagePath}" alt="" loading="lazy" />
          <span class="hair-card-badge ${recommended ? 'is-recommended' : ''}">${recommended ? 'Recommended' : 'Explore all'}</span>
        </span>
        <span class="hair-card-info">
          <span class="hair-card-name">${style.name}</span>
          <span class="hair-card-id">${style.catalogId} <span aria-hidden="true">·</span> ${style.gender}</span>
          <span class="hair-card-category">${style.length} hair <span aria-hidden="true">·</span> ${style.texture}</span>
          <span class="hair-card-face-shapes">For ${faceShapes} faces</span>
        </span>
        <span class="hair-card-action">${selected ? 'Selected' : 'Try this style'}</span>
      </button>
    `;
  }).join('');
}

async function selectHairstyle(hairstyleId) {
  const config = HAIRSTYLES[hairstyleId];
  if (!config || config.id === currentHairstyleConfig?.id || isHairstyleLoading) return;

  isHairstyleLoading = true;
  renderHairstyleCatalog();

  try {
    await loadHairstyle(config);
    currentHairstyleConfig = config;
  } catch (error) {
    console.error(`Could not switch to ${config.name}:`, error);
  } finally {
    isHairstyleLoading = false;
    renderHairstyleCatalog();
  }
}

catalogViewsElement.addEventListener('click', (event) => {
  const button = event.target.closest('[data-view-mode]');
  if (!button) return;
  catalogViewMode = button.dataset.viewMode;
  renderCatalogControls();
  renderHairstyleCatalog();
});

faceShapeFilterElement.addEventListener('change', () => {
  selectedCatalogFaceShape = faceShapeFilterElement.value;
  renderHairstyleCatalog();
});

hairLengthFilterElement.addEventListener('change', () => {
  selectedCatalogLength = hairLengthFilterElement.value;
  renderHairstyleCatalog();
});

hairTextureFilterElement.addEventListener('change', () => {
  selectedCatalogTexture = hairTextureFilterElement.value;
  renderHairstyleCatalog();
});

catalogElement.addEventListener('click', (event) => {
  const card = event.target.closest('[data-hairstyle-id]');
  if (!card || card.disabled) return;
  selectHairstyle(card.dataset.hairstyleId);
});

if (hairColorOptionsElement) {
  hairColorOptionsElement.addEventListener('click', (event) => {
    const swatch = event.target.closest('[data-hair-color-id]');
    if (swatch) selectHairColor(swatch.dataset.hairColorId);
  });
}

renderCatalogControls();
renderHairColorOptions();
renderHairstyleCatalog();

// ==========================================
// 6. MEDIAPIPE INITIALIZATION
// ==========================================

async function initializeFaceTracking() {
  status.textContent = 'Loading MediaPipe Face Landmarker...';

  const filesetResolver = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  );

  // Try GPU delegate first, fallback to CPU if unavailable
  let landmarker = null;
  try {
    landmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: '/models/face_landmarker.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.6,
      minFacePresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: true
    });
    console.log('MediaPipe FaceLandmarker initialized with GPU delegate.');
  } catch (gpuError) {
    console.warn('GPU delegate failed, falling back to CPU delegate:', gpuError);
    landmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: '/models/face_landmarker.task',
        delegate: 'CPU'
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.6,
      minFacePresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: true
    });
    console.log('MediaPipe FaceLandmarker initialized with CPU delegate.');
  }

  faceLandmarker = landmarker;

  // Initialize 3D Face Occlusion Mesh
  status.textContent = 'Loading 3D face occlusion mesh...';
  const occlusionMesh = await faceOcclusion.initialize('/models/canonical_face_model.obj');
  headAnchor.add(occlusionMesh);

  status.textContent = 'Face tracking & occlusion ready';
}

// ==========================================
// 7. PROCESS TRACKING FRAME
// ==========================================

function processTrackingFrame(timestamp) {
  if (
    !faceLandmarker ||
    video.readyState < 2 ||
    isProcessingFrame ||
    video.paused ||
    video.ended
  ) {
    return;
  }

  isProcessingFrame = true;

  try {
    const result = faceLandmarker.detectForVideo(video, timestamp);

    const hasFace =
      result &&
      result.faceLandmarks?.length > 0 &&
      result.facialTransformationMatrixes?.length > 0;

    if (hasFace) {
      if (!faceDetected) {
        faceDetected = true;
        headAnchor.visible = true;
        status.textContent = 'Face detected';
        if (faceConfidenceTimeout) {
          clearTimeout(faceConfidenceTimeout);
          faceConfidenceTimeout = null;
        }
      }

      const pose = result.facialTransformationMatrixes[0];
      const matrixData = pose.data;
      if (
        pose.rows !== 4 ||
        pose.columns !== 4 ||
        !matrixData ||
        matrixData.length !== 16 ||
        !matrixData.every(Number.isFinite)
      ) {
        throw new Error('MediaPipe returned an invalid facial transformation matrix');
      }
      rawPoseMatrix.fromArray(matrixData);
      rawPoseMatrix.decompose(rawPosition, rawQuaternion, rawScale);

      // Smooth translation, rotation, and the uniform scale encoded by the
      // canonical-to-runtime matrix. Omitting scale makes the overlay's size
      // diverge from the tracked face.
      const filteredPos = positionFilter.filter(rawPosition, timestamp);
      const filteredQuat = rotationFilter.filter(rawQuaternion, timestamp);
      const filteredScale = scaleFilter.filter(rawScale, timestamp);

      targetPosition.set(filteredPos.x, filteredPos.y, filteredPos.z);
      targetQuaternion.set(filteredQuat.x, filteredQuat.y, filteredQuat.z, filteredQuat.w);
      targetScale.set(filteredScale.x, filteredScale.y, filteredScale.z);

      headAnchor.position.copy(targetPosition);
      headAnchor.quaternion.copy(targetQuaternion);
      headAnchor.scale.copy(targetScale);

      // Reconstruct the occlusion vertices from the 468 detected landmarks.
      // Their normalized X/Y values are projected into the same metric camera
      // space as the pose matrix. Relative landmark Z is not absolute metric
      // depth, so the transformed canonical mesh supplies each vertex depth.
      headAnchor.updateMatrixWorld(true);
      const landmarks = result.faceLandmarks[0];
      const updatedOcclusion = faceOcclusion.updateFromLandmarks({
        landmarks,
        poseMatrix: rawPoseMatrix,
        anchorWorldMatrix: headAnchor.matrixWorld,
        verticalFovDegrees: 63.0,
        sourceAspect: (video.videoWidth || 1520) / (video.videoHeight || 720),
        timestamp
      });

      if (!updatedOcclusion) faceOcclusion.resetToCanonical();

    } else {
      // Face temporarily lost: maintain last valid pose briefly before hiding
      if (faceDetected && !faceConfidenceTimeout) {
        faceConfidenceTimeout = setTimeout(() => {
          faceDetected = false;
          headAnchor.visible = false;
          positionFilter.reset();
          rotationFilter.reset();
          scaleFilter.reset();
          status.textContent = 'Looking for your face...';
          faceConfidenceTimeout = null;
        }, 300); // 300ms grace period prevents flickering
      }
    }
  } catch (err) {
    console.error('Error during face detection:', err);
  } finally {
    isProcessingFrame = false;
  }
}

// ==========================================
// 8. WEBCAM STREAM & SYNCHRONIZATION
// ==========================================

async function startCamera() {
  try {
    startButton.disabled = true;
    status.textContent = 'Requesting camera access...';

    if (!faceLandmarker) {
      await initializeFaceTracking();
    }

    if (!hairModelScene) {
      await loadHairstyle(currentHairstyleConfig);
    }

const stream = await navigator.mediaDevices.getUserMedia({
  video: {
    facingMode: 'user',
    width: { ideal: 480, max: 480 },
    height: { ideal: 360, max: 360 },
    frameRate: { ideal: 30, min: 24 }
  },
  audio: false
});

    video.srcObject = stream;
    await video.play();

    updateCameraProjection();

    message.style.display = 'none';
    status.textContent = 'Looking for your face...';

    trackingRunning = true;
    setupFrameLoop();

  } catch (error) {
    console.error('Camera startup failed:', error);
    status.textContent = 'Could not start camera';
    message.textContent = `Camera error: ${error.message}`;
    message.style.display = 'block';
    startButton.disabled = false;
  }
}

function setupFrameLoop() {
  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
    function onVideoFrame(now) {
      if (!trackingRunning) return;

      processTrackingFrame(now);
      video.requestVideoFrameCallback(onVideoFrame);
    }

    video.requestVideoFrameCallback(onVideoFrame);
  } else {
    function fallbackTrackingLoop() {
      if (!trackingRunning) return;

      const now = performance.now();

      if (video.currentTime !== lastVideoTimestamp) {
        lastVideoTimestamp = video.currentTime;
        processTrackingFrame(now);
      }

      requestAnimationFrame(fallbackTrackingLoop);
    }

    requestAnimationFrame(fallbackTrackingLoop);
  }
}

// ==========================================
// 9. CAMERA PROJECTION & RESIZE
// ==========================================

function updateCameraProjection() {
  const containerWidth = container.clientWidth;
  const containerHeight = container.clientHeight;
  const videoWidth = video.videoWidth || 1280;
  const videoHeight = video.videoHeight || 720;

  if (!containerWidth || !containerHeight) return;

  const { fov, aspect } = calculateCameraParameters(
    containerWidth,
    containerHeight,
    videoWidth,
    videoHeight,
    63.0
  );

  camera.fov = fov;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();

  renderer.setSize(containerWidth, containerHeight);
}

window.addEventListener('resize', updateCameraProjection);

if (video) {
  video.addEventListener('loadedmetadata', updateCameraProjection);
}

// ==========================================
// 10. UI SLIDERS & CONTROLS
// ==========================================

setupOnboarding({
  root: onboardingRoot,
  onStartTracking: async (profile) => {
    // Keep a plain profile object available to future analysis modules and the
    // browser console before entering the existing camera/tracking flow.
    window.leMaquillageUserProfile = { ...profile };
    window.userProfile = window.leMaquillageUserProfile;
    recommendationFaceShape = profile.face_shape || '';
    renderCatalogControls();
    renderHairstyleCatalog();
    onboardingRoot.hidden = true;
    studioApp.hidden = false;
    status.textContent = 'Preparing live camera...';

    // The hidden studio has no measurable preview until it is made visible.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    updateCameraProjection();
    await startCamera();
  }
});

startButton.addEventListener('click', startCamera);

scaleSlider.addEventListener('input', (event) => {
  userScale = Number(event.target.value);
  updateUserTransform();
});

horizontalSlider.addEventListener('input', (event) => {
  userHorizontalOffset = Number(event.target.value) * 5.0; // Scaled to centimeters
  updateUserTransform();
});

verticalSlider.addEventListener('input', (event) => {
  userVerticalOffset = Number(event.target.value) * 5.0; // Scaled to centimeters
  updateUserTransform();
});

if (depthSlider) {
  depthSlider.addEventListener('input', (event) => {
    userDepthOffset = Number(event.target.value); // Centimeters directly
    updateUserTransform();
  });
}

rotationSlider.addEventListener('input', (event) => {
  userRotationOffset = THREE.MathUtils.degToRad(Number(event.target.value));
  updateUserTransform();
});

if (toggleDebugButton) {
  toggleDebugButton.textContent = 'Occlusion: Depth Only';
  toggleDebugButton.disabled = true;
  toggleDebugButton.title = 'The face occlusion mesh is intentionally invisible.';
}

// Load default hairstyle model immediately
loadHairstyle(currentHairstyleConfig).then(() => {
  renderHairstyleCatalog();
}).catch((err) => {
  console.warn('Initial hairstyle preload notice:', err);
});

// ==========================================
// 11. MAIN RENDER LOOP
// ==========================================

function animate() {
  requestAnimationFrame(animate);
  renderer.render(scene, camera);
}

animate();
