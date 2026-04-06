// ==========================================
// GestureLens — Main Application
// ==========================================

import * as THREE from 'three';

// ==========================================
// MediaPipe Hands Setup
// ==========================================

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/';

let handsModule = null;
let cameraModule = null;

async function loadMediaPipe() {
  // Load MediaPipe Hands
  const handsScript = document.createElement('script');
  handsScript.src = `${MEDIAPIPE_CDN}hands.js`;
  handsScript.crossOrigin = 'anonymous';
  document.head.appendChild(handsScript);
  await new Promise((resolve) => handsScript.onload = resolve);

  // Load drawing utils
  const drawScript = document.createElement('script');
  drawScript.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils@0.3.1675466124/drawing_utils.js';
  drawScript.crossOrigin = 'anonymous';
  document.head.appendChild(drawScript);
  await new Promise((resolve) => drawScript.onload = resolve);

  // Load camera utils
  const cameraScript = document.createElement('script');
  cameraScript.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils@0.3.1675466862/camera_utils.js';
  cameraScript.crossOrigin = 'anonymous';
  document.head.appendChild(cameraScript);
  await new Promise((resolve) => cameraScript.onload = resolve);
}

// ==========================================
// State
// ==========================================

const state = {
  currentModel: 'torus-knot',
  wireframe: false,
  recording: false,
  recordStartTime: 0,
  zoom: 1.0,
  targetZoom: 1.0,
  rotationX: 0,
  rotationY: 0,
  targetRotationX: 0,
  targetRotationY: 0,
  gesture: 'none',
  handDetected: false,
  prevPinchDist: null,
  prevHandPos: null,
  smoothZoom: 1.0,
  smoothRotX: 0,
  smoothRotY: 0,
  autoRotate: true, 
  autoRotateSpeed: 0.003,
};

// ==========================================
// DOM Elements
// ==========================================

const els = {
  loadingScreen: document.getElementById('loading-screen'),
  loadingStatus: document.getElementById('loading-status'),
  webcam: document.getElementById('webcam'),
  handCanvas: document.getElementById('hand-canvas'),
  threeCanvas: document.getElementById('three-canvas'),
  zoomValue: document.getElementById('zoom-value'),
  zoomBar: document.getElementById('zoom-bar'),
  rotationValue: document.getElementById('rotation-value'),
  gestureValue: document.getElementById('gesture-value'),
  hudZoom: document.getElementById('hud-zoom'),
  hudRotation: document.getElementById('hud-rotation'),
  hudGesture: document.getElementById('hud-gesture'),
  btnToggleModel: document.getElementById('btn-toggle-model'),
  btnToggleWireframe: document.getElementById('btn-toggle-wireframe'),
  btnRecord: document.getElementById('btn-record'),
  btnDismissInstructions: document.getElementById('btn-dismiss-instructions'),
  instructionsPanel: document.getElementById('instructions-panel'),
  modelSelector: document.getElementById('model-selector'),
  recordingIndicator: document.getElementById('recording-indicator'),
  recTimer: document.getElementById('rec-timer'),
  fpsValue: document.getElementById('fps-value'),
};

// ==========================================
// Three.js Scene Setup
// ==========================================

let scene, camera, renderer, mainMesh, wireframeMesh;
let envLight, pointLight1, pointLight2;

function initThree() {
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.z = 5;

  renderer = new THREE.WebGLRenderer({
    canvas: els.threeCanvas,
    alpha: true,
    antialias: true,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  // Lighting
  envLight = new THREE.AmbientLight(0x6c5ce7, 0.4);
  scene.add(envLight);

  pointLight1 = new THREE.PointLight(0x6c5ce7, 2, 20);
  pointLight1.position.set(3, 3, 3);
  scene.add(pointLight1);

  pointLight2 = new THREE.PointLight(0x00cec9, 1.5, 20);
  pointLight2.position.set(-3, -2, 4);
  scene.add(pointLight2);

  const rimLight = new THREE.PointLight(0xa29bfe, 1, 15);
  rimLight.position.set(0, 5, -3);
  scene.add(rimLight);

  // Create initial model
  createModel(state.currentModel);

  // Handle resize
  window.addEventListener('resize', onResize);
}

function createGeometry(type) {
  switch (type) {
    case 'torus-knot':
      return new THREE.TorusKnotGeometry(1, 0.35, 128, 32);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(1.3, 1);
    case 'octahedron':
      return new THREE.OctahedronGeometry(1.4, 0);
    case 'dodecahedron':
      return new THREE.DodecahedronGeometry(1.3, 0);
    case 'sphere':
      return new THREE.SphereGeometry(1.3, 64, 64);
    case 'cube':
      return new THREE.BoxGeometry(1.8, 1.8, 1.8, 4, 4, 4);
    default:
      return new THREE.TorusKnotGeometry(1, 0.35, 128, 32);
  }
}

function createModel(type) {
  // Remove old meshes
  if (mainMesh) {
    scene.remove(mainMesh);
    mainMesh.geometry.dispose();
    mainMesh.material.dispose();
  }
  if (wireframeMesh) {
    scene.remove(wireframeMesh);
    wireframeMesh.geometry.dispose();
    wireframeMesh.material.dispose();
  }

  const geometry = createGeometry(type);

  // Main material — glass-like with refraction look
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x6c5ce7,
    metalness: 0.1,
    roughness: 0.15,
    transmission: 0.85,
    thickness: 1.5,
    transparent: true,
    opacity: 0.7,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.5,
    side: THREE.DoubleSide,
  });

  mainMesh = new THREE.Mesh(geometry, material);
  scene.add(mainMesh);

  // Wireframe overlay
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0xa29bfe,
    wireframe: true,
    transparent: true,
    opacity: state.wireframe ? 0.4 : 0,
  });

  wireframeMesh = new THREE.Mesh(geometry.clone(), wireMat);
  scene.add(wireframeMesh);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Resize hand canvas
  els.handCanvas.width = window.innerWidth;
  els.handCanvas.height = window.innerHeight;
}

// ==========================================
// Hand Gesture Detection
// ==========================================

function getDistance(p1, p2) {
  return Math.sqrt(
    (p1.x - p2.x) ** 2 +
    (p1.y - p2.y) ** 2 +
    ((p1.z || 0) - (p2.z || 0)) ** 2
  );
}

function detectGesture(landmarks) {
  if (!landmarks || landmarks.length === 0) return 'none';

  // Key landmarks
  const thumb_tip = landmarks[4];
  const index_tip = landmarks[8];
  const middle_tip = landmarks[12];
  const ring_tip = landmarks[16];
  const pinky_tip = landmarks[20];
  const wrist = landmarks[0];

  const index_mcp = landmarks[5];
  const middle_mcp = landmarks[9];
  const ring_mcp = landmarks[13];
  const pinky_mcp = landmarks[17];

  // Check if fingers are extended
  const indexUp = index_tip.y < index_mcp.y;
  const middleUp = middle_tip.y < middle_mcp.y;
  const ringUp = ring_tip.y < ring_mcp.y;
  const pinkyUp = pinky_tip.y < pinky_mcp.y;

  // Pinch detection
  const pinchDist = getDistance(thumb_tip, index_tip);
  if (pinchDist < 0.08) {
    return 'pinch';
  }

  // Open hand (all fingers extended)
  if (indexUp && middleUp && ringUp && pinkyUp) {
    return 'open';
  }

  // Fist (no fingers extended)
  if (!indexUp && !middleUp && !ringUp && !pinkyUp) {
    return 'fist';
  }

  return 'partial';
}

function processHandLandmarks(results) {
  const canvasCtx = els.handCanvas.getContext('2d');
  canvasCtx.clearRect(0, 0, els.handCanvas.width, els.handCanvas.height);

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    const landmarks = results.multiHandLandmarks[0];
    state.handDetected = true;

    // Draw hand landmarks with style
    drawStylizedHand(canvasCtx, landmarks);

    // Detect gesture
    const gesture = detectGesture(landmarks);
    state.gesture = gesture;

    const thumb_tip = landmarks[4];
    const index_tip = landmarks[8];
    const palm = landmarks[9]; // middle finger MCP as palm center

    switch (gesture) {
      case 'pinch': {
        // Pinch zoom
        const pinchDist = getDistance(thumb_tip, index_tip);

        if (state.prevPinchDist !== null) {
          const delta = (pinchDist - state.prevPinchDist) * 15;
          state.targetZoom = Math.max(0.3, Math.min(3.0, state.targetZoom + delta));
        }
        state.prevPinchDist = pinchDist;
        state.autoRotate = false;

        // Draw pinch indicator
        drawPinchIndicator(canvasCtx, thumb_tip, index_tip, pinchDist);
        break;
      }

      case 'open': {
        // Rotate with open hand
        state.prevPinchDist = null;
        state.autoRotate = false;

        if (state.prevHandPos) {
          const dx = (palm.x - state.prevHandPos.x) * 8;
          const dy = (palm.y - state.prevHandPos.y) * 8;
          state.targetRotationY += dx;
          state.targetRotationX += dy;
        }
        state.prevHandPos = { x: palm.x, y: palm.y };
        break;
      }

      case 'fist': {
        // Reset
        state.prevPinchDist = null;
        state.prevHandPos = null;
        state.targetZoom = 1.0;
        state.targetRotationX = 0;
        state.targetRotationY = 0;
        state.autoRotate = true;
        break;
      }

      default: {
        state.prevPinchDist = null;
        state.prevHandPos = null;
        break;
      }
    }
  } else {
    state.handDetected = false;
    state.gesture = 'none';
    state.prevPinchDist = null;
    state.prevHandPos = null;
  }
}

// ==========================================
// Drawing Utilities
// ==========================================

function drawStylizedHand(ctx, landmarks) {
  const w = els.handCanvas.width;
  const h = els.handCanvas.height;

  // Draw connections
  const connections = [
    [0,1],[1,2],[2,3],[3,4],         // thumb
    [0,5],[5,6],[6,7],[7,8],         // index
    [0,9],[9,10],[10,11],[11,12],    // middle
    [0,13],[13,14],[14,15],[15,16],  // ring
    [0,17],[17,18],[18,19],[19,20],  // pinky
    [5,9],[9,13],[13,17],            // palm
  ];

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(162, 155, 254, 0.6)';
  ctx.shadowColor = 'rgba(108, 92, 231, 0.5)';
  ctx.shadowBlur = 8;

  for (const [i, j] of connections) {
    const p1 = landmarks[i];
    const p2 = landmarks[j];
    ctx.beginPath();
    ctx.moveTo(p1.x * w, p1.y * h);
    ctx.lineTo(p2.x * w, p2.y * h);
    ctx.stroke();
  }

  // Draw landmarks
  ctx.shadowBlur = 0;
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const x = lm.x * w;
    const y = lm.y * h;

    // Tips glow more
    const isTip = [4, 8, 12, 16, 20].includes(i);
    const radius = isTip ? 5 : 3;

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);

    if (isTip) {
      ctx.fillStyle = 'rgba(0, 206, 201, 0.9)';
      ctx.shadowColor = 'rgba(0, 206, 201, 0.6)';
      ctx.shadowBlur = 12;
    } else {
      ctx.fillStyle = 'rgba(162, 155, 254, 0.7)';
      ctx.shadowBlur = 0;
    }
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function drawPinchIndicator(ctx, thumb, index, dist) {
  const w = els.handCanvas.width;
  const h = els.handCanvas.height;

  const x1 = thumb.x * w;
  const y1 = thumb.y * h;
  const x2 = index.x * w;
  const y2 = index.y * h;

  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;

  // Draw circle at pinch point
  const radius = Math.max(10, dist * w * 0.5);

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(108, 92, 231, ${0.3 + (1 - dist) * 0.7})`;
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(108, 92, 231, 0.8)';
  ctx.shadowBlur = 15;
  ctx.stroke();

  // Inner dot
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(108, 92, 231, 0.9)';
  ctx.fill();

  ctx.shadowBlur = 0;
}

// ==========================================
// Animation Loop
// ==========================================

let lastTime = 0;
let frameCount = 0;
let fpsTimer = 0;

function animate(time) {
  requestAnimationFrame(animate);

  const delta = (time - lastTime) / 1000;
  lastTime = time;

  // FPS
  frameCount++;
  fpsTimer += delta;
  if (fpsTimer >= 0.5) {
    els.fpsValue.textContent = Math.round(frameCount / fpsTimer);
    frameCount = 0;
    fpsTimer = 0;
  }

  // Smooth interpolation
  const lerpFactor = 0.08;
  state.smoothZoom += (state.targetZoom - state.smoothZoom) * lerpFactor;
  state.smoothRotX += (state.targetRotationX - state.smoothRotX) * lerpFactor;
  state.smoothRotY += (state.targetRotationY - state.smoothRotY) * lerpFactor;

  if (mainMesh) {
    // Apply zoom
    const s = state.smoothZoom;
    mainMesh.scale.set(s, s, s);
    if (wireframeMesh) wireframeMesh.scale.set(s, s, s);

    // Apply rotation
    if (state.autoRotate) {
      mainMesh.rotation.y += state.autoRotateSpeed;
      mainMesh.rotation.x = Math.sin(time * 0.0003) * 0.2;
      if (wireframeMesh) {
        wireframeMesh.rotation.copy(mainMesh.rotation);
      }
    } else {
      mainMesh.rotation.x = state.smoothRotX;
      mainMesh.rotation.y = state.smoothRotY;
      if (wireframeMesh) {
        wireframeMesh.rotation.copy(mainMesh.rotation);
      }
    }

    // Animate lights
    pointLight1.position.x = Math.sin(time * 0.001) * 4;
    pointLight1.position.y = Math.cos(time * 0.0008) * 3;
    pointLight2.position.x = Math.cos(time * 0.0012) * 4;
    pointLight2.position.z = 3 + Math.sin(time * 0.0006) * 2;
  }

  // Update HUD
  updateHUD();

  renderer.render(scene, camera);
}

// ==========================================
// HUD Updates
// ==========================================

function updateHUD() {
  // Zoom
  els.zoomValue.textContent = `${state.smoothZoom.toFixed(1)}x`;
  const zoomPercent = ((state.smoothZoom - 0.3) / (3.0 - 0.3)) * 100;
  els.zoomBar.style.width = `${zoomPercent}%`;

  // Rotation
  const rotDeg = Math.round((state.smoothRotY * 180 / Math.PI) % 360);
  els.rotationValue.textContent = `${rotDeg}°`;

  // Gesture
  const gestureLabels = {
    'none': 'No Hand',
    'pinch': '🔍 Pinching',
    'open': '✋ Rotating',
    'fist': '✊ Reset',
    'partial': '🤚 Partial',
  };
  els.gestureValue.textContent = gestureLabels[state.gesture] || 'Waiting...';

  // Active states
  els.hudZoom.classList.toggle('active', state.gesture === 'pinch');
  els.hudRotation.classList.toggle('active', state.gesture === 'open');
  els.hudGesture.classList.toggle('active', state.handDetected);
}

// ==========================================
// Recording Timer
// ==========================================

let recInterval = null;

function startRecording() {
  state.recording = true;
  state.recordStartTime = Date.now();
  els.btnRecord.classList.add('recording');
  els.recordingIndicator.classList.remove('hidden');

  recInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - state.recordStartTime) / 1000);
    const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const secs = String(elapsed % 60).padStart(2, '0');
    els.recTimer.textContent = `${mins}:${secs}`;
  }, 1000);
}

function stopRecording() {
  state.recording = false;
  els.btnRecord.classList.remove('recording');
  els.recordingIndicator.classList.add('hidden');
  clearInterval(recInterval);
  els.recTimer.textContent = '00:00';
}

// ==========================================
// Event Listeners
// ==========================================

function setupEvents() {
  // Toggle model selector
  els.btnToggleModel.addEventListener('click', () => {
    els.modelSelector.classList.toggle('hidden');
  });

  // Model selection
  document.querySelectorAll('.model-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modelType = btn.dataset.model;
      state.currentModel = modelType;

      document.querySelectorAll('.model-option').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      createModel(modelType);
      els.modelSelector.classList.add('hidden');
    });
  });

  // Toggle wireframe
  els.btnToggleWireframe.addEventListener('click', () => {
    state.wireframe = !state.wireframe;
    els.btnToggleWireframe.classList.toggle('active', state.wireframe);

    if (wireframeMesh) {
      wireframeMesh.material.opacity = state.wireframe ? 0.4 : 0;
    }
  });

  // Record toggle
  els.btnRecord.addEventListener('click', () => {
    if (state.recording) {
      stopRecording();
    } else {
      startRecording();
    }
  });

  // Dismiss instructions
  els.btnDismissInstructions.addEventListener('click', () => {
    els.instructionsPanel.classList.add('hidden');
  });

  // Click outside model selector to close
  document.addEventListener('click', (e) => {
    if (!els.modelSelector.contains(e.target) && !els.btnToggleModel.contains(e.target)) {
      els.modelSelector.classList.add('hidden');
    }
  });

  // Fallback mouse/touch controls for when hand tracking isn't available
  let isDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  els.threeCanvas.style.pointerEvents = 'auto';

  els.threeCanvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    state.autoRotate = false;
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = (e.clientX - lastMouseX) * 0.01;
    const dy = (e.clientY - lastMouseY) * 0.01;
    state.targetRotationY += dx;
    state.targetRotationX += dy;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  // Mouse wheel zoom
  els.threeCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomDelta = e.deltaY > 0 ? -0.1 : 0.1;
    state.targetZoom = Math.max(0.3, Math.min(3.0, state.targetZoom + zoomDelta));
    state.autoRotate = false;
  }, { passive: false });

  // Double click to reset
  els.threeCanvas.addEventListener('dblclick', () => {
    state.targetZoom = 1.0;
    state.targetRotationX = 0;
    state.targetRotationY = 0;
    state.autoRotate = true;
  });
}

// ==========================================
// Initialization
// ==========================================

async function init() {
  try {
    els.loadingStatus.textContent = 'Loading 3D engine...';
    initThree();

    els.loadingStatus.textContent = 'Loading hand tracking...';
    await loadMediaPipe();

    els.loadingStatus.textContent = 'Starting camera...';

    // Setup hand canvas
    els.handCanvas.width = window.innerWidth;
    els.handCanvas.height = window.innerHeight;

    // Initialize MediaPipe Hands
    const hands = new window.Hands({
      locateFile: (file) => `${MEDIAPIPE_CDN}${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.5,
    });

    hands.onResults(processHandLandmarks);

    // Start webcam
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user',
      },
    });

    els.webcam.srcObject = stream;
    await els.webcam.play();

    els.loadingStatus.textContent = 'Initializing hand detection...';

    // Start camera loop
    const mpCamera = new window.Camera(els.webcam, {
      onFrame: async () => {
        await hands.send({ image: els.webcam });
      },
      width: 1280,
      height: 720,
    });
    await mpCamera.start();

    // Setup UI events
    setupEvents();

    // Start animation
    requestAnimationFrame(animate);

    // Hide loading screen
    els.loadingStatus.textContent = 'Ready!';
    setTimeout(() => {
      els.loadingScreen.classList.add('fade-out');
    }, 500);

  } catch (error) {
    console.error('Initialization error:', error);
    els.loadingStatus.textContent = `Error: ${error.message}. Please allow camera access and reload.`;
    
    // Still start Three.js with mouse controls
    if (renderer) {
      setupEvents();
      requestAnimationFrame(animate);
      setTimeout(() => {
        els.loadingScreen.classList.add('fade-out');
      }, 2000);
    }
  }
}

// Start application
init();
