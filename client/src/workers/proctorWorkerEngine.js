/**
 * @file proctorWorkerEngine.js
 * Off-main-thread AI proctoring worker engine:
 * - Adaptive frame rate controller (default: 5 fps face landmarks, 1 fps object detection)
 * - Auto-throttles down when per-frame processing exceeds 120 ms
 * - Manual Low-Power mode toggle support
 * - OffscreenCanvas (max 480px) + ImageBitmap zero-copy handling
 * - Complete off-main-thread inference (MediaPipe, COCO-SSD, face-api) & rule escalation
 */

import { deriveHeadPoseFromMatrix, calculateIrisOffset, calculateEuclideanDistance } from '../services/vision/poseMath.js';

export const MAX_INFERENCE_DIMENSION = 480;
export const AUTO_THROTTLE_THRESHOLD_MS = 120;

export const RATE_TIERS = {
  0: {
    label: 'normal',
    landmarkFps: 5,
    landmarkIntervalMs: 200, // 5 fps
    objectFps: 1,
    objectIntervalMs: 1000, // 1 fps
    identityIntervalMs: 5000 // 0.2 fps
  },
  1: {
    label: 'throttled',
    landmarkFps: 2.5,
    landmarkIntervalMs: 400, // 2.5 fps
    objectFps: 0.5,
    objectIntervalMs: 2000, // 0.5 fps
    identityIntervalMs: 6000
  },
  2: {
    label: 'low-power',
    landmarkFps: 1,
    landmarkIntervalMs: 1000, // 1 fps
    objectFps: 0.2,
    objectIntervalMs: 5000, // 0.2 fps (or skipped in manual low-power)
    identityIntervalMs: 8000
  }
};

export const PROHIBITED_OBJECT_CLASSES = new Set([
  'cell phone',
  'phone',
  'book',
  'laptop',
  'tv',
  'television'
]);

export const PROCTOR_THRESHOLDS = {
  maxYawDeg: 25,
  maxPitchDeg: 20,
  maxIrisOffset: 0.25,
  maxEmbeddingDistance: 0.50,
  durations: {
    lookingAwayYellowMs: 1500,
    lookingAwayOrangeMs: 3500,
    noFaceYellowMs: 1200,
    noFaceOrangeMs: 3000,
    noFaceRedMs: 6000,
    writeSpeechMs: 1200
  },
  escalation: {
    yellowsToOrange: 3,
    orangesToRed: 3
  }
};

/**
 * Caps dimensions at MAX_INFERENCE_DIMENSION (480px) while preserving aspect ratio.
 */
export function computeCappedDimensions(width, height, maxDim = MAX_INFERENCE_DIMENSION) {
  const safeW = Math.max(1, Number(width) || 320);
  const safeH = Math.max(1, Number(height) || 240);
  const maxSide = Math.max(safeW, safeH);
  if (maxSide <= maxDim) {
    return { width: safeW, height: safeH };
  }
  const scale = maxDim / maxSide;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale))
  };
}

/**
 * Adaptive frame-rate controller.
 * Runs landmarks at 5 fps (200ms) and object detection at 1 fps (1000ms) by default.
 * Automatically throttles down when frame processing exceeds 120 ms.
 */
export class AdaptiveRateController {
  constructor() {
    this.throttleLevel = 0; // 0 = 5fps/1fps, 1 = 2.5fps/0.5fps, 2 = 1fps/0.2fps
    this.manualLowPowerMode = false;
    this.isAutoThrottled = false;

    this.lastLandmarkTime = 0;
    this.lastObjectTime = 0;
    this.lastIdentityTime = 0;

    this.costWindow = [];
    this.allCostsSample = [];
    this.consecutiveSlowFrames = 0;
    this.consecutiveFastFrames = 0;
    this.framesProcessed = 0;
    this.slowFramesCount = 0;
    this.lastFrameCostMs = 0;
  }

  setLowPowerMode(enabled) {
    this.manualLowPowerMode = Boolean(enabled);
    if (this.manualLowPowerMode) {
      this.throttleLevel = 2;
    } else if (!this.isAutoThrottled) {
      this.throttleLevel = 0;
    }
  }

  getActiveConfig() {
    const tier = this.manualLowPowerMode ? 2 : this.throttleLevel;
    const base = RATE_TIERS[tier] || RATE_TIERS[0];
    return {
      ...base,
      throttleLevel: tier,
      objectFps: this.manualLowPowerMode ? 0 : base.objectFps,
      skipObjects: this.manualLowPowerMode
    };
  }

  shouldRunLandmarks(nowMs) {
    const cfg = this.getActiveConfig();
    if (this.lastLandmarkTime === 0 || nowMs - this.lastLandmarkTime >= cfg.landmarkIntervalMs) {
      this.lastLandmarkTime = nowMs;
      return true;
    }
    return false;
  }

  shouldRunObjects(nowMs) {
    const cfg = this.getActiveConfig();
    if (cfg.skipObjects) return false;
    if (this.lastObjectTime === 0 || nowMs - this.lastObjectTime >= cfg.objectIntervalMs) {
      this.lastObjectTime = nowMs;
      return true;
    }
    return false;
  }

  shouldRunIdentity(nowMs) {
    const cfg = this.getActiveConfig();
    if (this.lastIdentityTime === 0 || nowMs - this.lastIdentityTime >= cfg.identityIntervalMs) {
      this.lastIdentityTime = nowMs;
      return true;
    }
    return false;
  }

  /**
   * Records frame processing latency and triggers adaptive throttling if > 120 ms.
   */
  recordFrameCost(costMs) {
    const safeCost = Math.max(0, Number(costMs) || 0);
    this.lastFrameCostMs = Number(safeCost.toFixed(2));
    this.framesProcessed += 1;

    this.costWindow.push(safeCost);
    if (this.costWindow.length > 8) {
      this.costWindow.shift();
    }

    this.allCostsSample.push(safeCost);
    if (this.allCostsSample.length > 200) {
      this.allCostsSample.shift();
    }

    if (safeCost > AUTO_THROTTLE_THRESHOLD_MS) {
      this.slowFramesCount += 1;
      this.consecutiveSlowFrames += 1;
      this.consecutiveFastFrames = 0;

      // Immediately throttle down when frame exceeds 120 ms
      if (this.throttleLevel < 2) {
        this.throttleLevel = Math.min(2, this.throttleLevel + 1);
      }
      this.isAutoThrottled = true;
    } else {
      this.consecutiveSlowFrames = 0;
      const avgCost = this.getAvgCostMs();

      // Recover gradually if sustained < 60ms and not locked by manual low-power mode
      if (!this.manualLowPowerMode && safeCost < 60 && avgCost < 60) {
        this.consecutiveFastFrames += 1;
        if (this.consecutiveFastFrames >= 10 && this.throttleLevel > 0) {
          this.throttleLevel = Math.max(0, this.throttleLevel - 1);
          this.consecutiveFastFrames = 0;
          if (this.throttleLevel === 0) {
            this.isAutoThrottled = false;
          }
        }
      } else {
        this.consecutiveFastFrames = 0;
      }
    }

    return this.getMetrics();
  }

  getAvgCostMs() {
    if (this.costWindow.length === 0) return 0;
    const sum = this.costWindow.reduce((a, b) => a + b, 0);
    return Number((sum / this.costWindow.length).toFixed(2));
  }

  getP95CostMs() {
    if (this.allCostsSample.length === 0) return 0;
    const sorted = [...this.allCostsSample].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return Number(sorted[idx].toFixed(2));
  }

  getMetrics() {
    const cfg = this.getActiveConfig();
    return {
      frameCostMs: this.lastFrameCostMs,
      avgFrameCostMs: this.getAvgCostMs(),
      p95FrameCostMs: this.getP95CostMs(),
      landmarkFps: cfg.landmarkFps,
      landmarkIntervalMs: cfg.landmarkIntervalMs,
      objectFps: cfg.objectFps,
      objectIntervalMs: cfg.objectIntervalMs,
      throttleLevel: cfg.throttleLevel,
      tierLabel: cfg.label,
      isThrottled: cfg.throttleLevel > 0,
      isAutoThrottled: this.isAutoThrottled,
      isLowPowerMode: this.manualLowPowerMode,
      framesProcessed: this.framesProcessed,
      slowFramesCount: this.slowFramesCount
    };
  }

  resetTimers() {
    this.lastLandmarkTime = 0;
    this.lastObjectTime = 0;
    this.lastIdentityTime = 0;
  }
}

/**
 * Stateful proctoring rules & multi-strike escalation evaluator.
 */
export class WorkerRuleEngine {
  constructor() {
    this.noFaceStartTime = null;
    this.lookingAwayStartTime = null;
    this.writeSpeechStartTime = null;
    this.eventHistory = [];
  }

  reset() {
    this.noFaceStartTime = null;
    this.lookingAwayStartTime = null;
    this.writeSpeechStartTime = null;
    this.eventHistory = [];
  }

  pause() {
    this.noFaceStartTime = null;
    this.lookingAwayStartTime = null;
    this.writeSpeechStartTime = null;
  }

  applyEscalation(event) {
    const initialSeverity = event.severity || 'yellow';
    const pastYellows = this.eventHistory.filter((e) => e.severity === 'yellow').length;
    const pastOranges = this.eventHistory.filter((e) => e.severity === 'orange').length;

    let finalSeverity = initialSeverity;
    let isEscalated = false;
    let escalationReason = null;

    if (initialSeverity === 'yellow') {
      const totalYellows = pastYellows + 1;
      if (
        totalYellows >= PROCTOR_THRESHOLDS.escalation.yellowsToOrange &&
        totalYellows % PROCTOR_THRESHOLDS.escalation.yellowsToOrange === 0
      ) {
        finalSeverity = 'orange';
        isEscalated = true;
        escalationReason = `${PROCTOR_THRESHOLDS.escalation.yellowsToOrange} yellow warnings escalated to ORANGE`;
      }
    }

    if (finalSeverity === 'orange') {
      const effectiveOranges = pastOranges + 1;
      if (effectiveOranges >= PROCTOR_THRESHOLDS.escalation.orangesToRed) {
        finalSeverity = 'red';
        isEscalated = true;
        escalationReason = `${effectiveOranges} orange infractions escalated to RED`;
      }
    }

    if (initialSeverity === 'red') {
      finalSeverity = 'red';
    }

    const resultEvent = {
      ...event,
      initialSeverity,
      severity: finalSeverity,
      isEscalated,
      escalationReason
    };

    this.eventHistory.push(resultEvent);
    if (this.eventHistory.length > 100) {
      this.eventHistory.shift();
    }

    return resultEvent;
  }

  evaluate({
    faceCount = 0,
    yaw = 0,
    pitch = 0,
    roll = 0,
    irisOffset = 0,
    isLookingAway = false,
    objects = [],
    identityResult = null,
    audioMetrics = {},
    timestamp = Date.now()
  } = {}) {
    const detectedEvents = [];
    const isoTimestamp = new Date(timestamp).toISOString();

    if (faceCount > 1) {
      detectedEvents.push(
        this.applyEscalation({
          type: 'MULTIPLE_FACES',
          severity: 'red',
          confidence: 0.98,
          metadata: { faceCount },
          timestamp: isoTimestamp
        })
      );
    }

    if (faceCount === 0) {
      if (!this.noFaceStartTime) {
        this.noFaceStartTime = timestamp;
      }
      const durationMs = timestamp - this.noFaceStartTime;
      if (durationMs >= PROCTOR_THRESHOLDS.durations.noFaceYellowMs) {
        let severity = 'yellow';
        if (durationMs >= PROCTOR_THRESHOLDS.durations.noFaceRedMs) {
          severity = 'red';
        } else if (durationMs >= PROCTOR_THRESHOLDS.durations.noFaceOrangeMs) {
          severity = 'orange';
        }

        detectedEvents.push(
          this.applyEscalation({
            type: 'NO_FACE',
            severity,
            durationMs,
            confidence: 0.95,
            metadata: { durationMs },
            timestamp: isoTimestamp
          })
        );
      }
    } else {
      this.noFaceStartTime = null;
    }

    const hasPoseDeviation =
      isLookingAway ||
      Math.abs(yaw) > PROCTOR_THRESHOLDS.maxYawDeg ||
      Math.abs(pitch) > PROCTOR_THRESHOLDS.maxPitchDeg ||
      irisOffset > PROCTOR_THRESHOLDS.maxIrisOffset;

    if (faceCount === 1 && hasPoseDeviation) {
      if (!this.lookingAwayStartTime) {
        this.lookingAwayStartTime = timestamp;
      }
      const durationMs = timestamp - this.lookingAwayStartTime;
      if (durationMs >= PROCTOR_THRESHOLDS.durations.lookingAwayYellowMs) {
        const severity = durationMs >= PROCTOR_THRESHOLDS.durations.lookingAwayOrangeMs ? 'orange' : 'yellow';
        detectedEvents.push(
          this.applyEscalation({
            type: 'LOOKING_AWAY',
            severity,
            durationMs,
            confidence: 0.9,
            metadata: { yaw, pitch, roll, irisOffset, durationMs },
            timestamp: isoTimestamp
          })
        );
      }
    } else {
      this.lookingAwayStartTime = null;
    }

    if (Array.isArray(objects) && objects.length > 0) {
      detectedEvents.push(
        this.applyEscalation({
          type: 'PROHIBITED_OBJECT',
          severity: 'red',
          confidence: objects[0].score || 0.85,
          metadata: { detectedObjects: objects },
          timestamp: isoTimestamp
        })
      );
    }

    if (identityResult && identityResult.faceFound && !identityResult.isMatch) {
      detectedEvents.push(
        this.applyEscalation({
          type: 'IDENTITY_MISMATCH',
          severity: 'red',
          confidence: Math.min(0.99, Number((0.7 + identityResult.distance * 0.3).toFixed(2))),
          metadata: {
            distance: identityResult.distance,
            threshold: identityResult.threshold
          },
          timestamp: isoTimestamp
        })
      );
    }

    if (audioMetrics?.isWriteMode && audioMetrics?.speechDetected) {
      if (!this.writeSpeechStartTime) {
        this.writeSpeechStartTime = timestamp;
      }
      if (timestamp - this.writeSpeechStartTime >= PROCTOR_THRESHOLDS.durations.writeSpeechMs) {
        detectedEvents.push(
          this.applyEscalation({
            type: 'SPEECH_IN_WRITE_MODE',
            severity: 'yellow',
            confidence: 0.88,
            metadata: { volume: audioMetrics.volume, mode: 'write' },
            timestamp: isoTimestamp
          })
        );
      }
    } else {
      this.writeSpeechStartTime = null;
    }

    if ((audioMetrics?.twoSpeakerVariance ?? 0) >= 0.35) {
      detectedEvents.push(
        this.applyEscalation({
          type: 'TWO_SPEAKER_HEURISTIC',
          severity: 'orange',
          confidence: 0.85,
          metadata: { formantVariance: audioMetrics.twoSpeakerVariance },
          timestamp: isoTimestamp
        })
      );
    }

    return detectedEvents;
  }
}

/**
 * Installs MediaPipe Module-Worker loader shim on worker global scope so
 * `FilesetResolver.forVisionTasks` resolves cleanly without `document`.
 */
export function ensureWorkerMediaPipeShim() {
  if (typeof self === 'undefined') return;
  if (typeof self.importScripts !== 'function') {
    self.importScripts = () => {
      throw new TypeError('Module workers use ES import fallback');
    };
  }
  if (typeof self.import !== 'function') {
    self.import = async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Worker script load failed (${res.status}): ${url}`);
      const code = await res.text();
      const runner = new Function(
        `${code}\nif (typeof ModuleFactory !== 'undefined') { self.ModuleFactory = ModuleFactory; }`
      );
      runner.call(self);
    };
  }
}

/**
 * Worker Vision Inference Host (runs inside Web Worker using OffscreenCanvas + ImageBitmap).
 */
export class WorkerVisionHost {
  constructor() {
    this.landmarker = null;
    this.objectDetector = null;
    this.faceapi = null;
    this.faceApiReady = false;
    this.initPromise = null;
    this.offscreenCanvas = null;
    this.offscreenCtx = null;
    this.lastVideoTimestampMs = 0;

    this.rateController = new AdaptiveRateController();
    this.ruleEngine = new WorkerRuleEngine();
  }

  getOffscreenCanvas(width, height) {
    const capped = computeCappedDimensions(width, height, MAX_INFERENCE_DIMENSION);
    if (typeof OffscreenCanvas === 'undefined') {
      return null;
    }
    if (!this.offscreenCanvas) {
      this.offscreenCanvas = new OffscreenCanvas(capped.width, capped.height);
      this.offscreenCtx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });
    } else if (this.offscreenCanvas.width !== capped.width || this.offscreenCanvas.height !== capped.height) {
      this.offscreenCanvas.width = capped.width;
      this.offscreenCanvas.height = capped.height;
    }
    return this.offscreenCanvas;
  }

  async initModels({
    wasmPath = '/models/mediapipe/wasm',
    modelPath = '/models/mediapipe/face_landmarker.task',
    cocoModelUrl = '/models/coco-ssd/model.json',
    faceApiUri = '/models/face-api'
  } = {}) {
    if (this.landmarker && this.objectDetector && this.faceApiReady) {
      return true;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        ensureWorkerMediaPipeShim();

        const [mpMod, tfMod, cocoMod, faceApiMod] = await Promise.all([
          import('@mediapipe/tasks-vision'),
          import('@tensorflow/tfjs'),
          import('@tensorflow-models/coco-ssd'),
          import('@vladmandic/face-api')
        ]);

        // 1. Initialize MediaPipe FaceLandmarker inside Worker
        const visionWasm = await mpMod.FilesetResolver.forVisionTasks(wasmPath);
        try {
          this.landmarker = await mpMod.FaceLandmarker.createFromOptions(visionWasm, {
            baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numFaces: 2,
            outputFacialTransformationMatrixes: true,
            outputFaceBlendshapes: false
          });
        } catch {
          this.landmarker = await mpMod.FaceLandmarker.createFromOptions(visionWasm, {
            baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numFaces: 2,
            outputFacialTransformationMatrixes: true,
            outputFaceBlendshapes: false
          });
        }

        // 2. Initialize TensorFlow + COCO-SSD inside Worker
        await tfMod.ready();
        this.objectDetector = await cocoMod.load({
          base: 'lite_mobilenet_v2',
          modelUrl: cocoModelUrl
        });

        // 3. Initialize face-api networks inside Worker (configure OffscreenCanvas env when no DOM)
        if (faceApiMod?.env?.setEnv && typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') {
          faceApiMod.env.setEnv({
            Canvas: OffscreenCanvas,
            CanvasRenderingContext2D:
              typeof OffscreenCanvasRenderingContext2D !== 'undefined'
                ? OffscreenCanvasRenderingContext2D
                : class {},
            Image: typeof ImageBitmap !== 'undefined' ? ImageBitmap : class {},
            ImageData: typeof ImageData !== 'undefined' ? ImageData : class {},
            Video: class {},
            createCanvasElement: () => new OffscreenCanvas(1, 1),
            createImageElement: () => {
              throw new Error('Image element unavailable in Web Worker');
            },
            createVideoElement: () => {
              throw new Error('Video element unavailable in Web Worker');
            },
            fetch: (...args) => fetch(...args),
            readFile: () => {
              throw new Error('readFile unavailable in Web Worker');
            }
          });
        }
        this.faceapi = faceApiMod;
        await Promise.all([
          faceApiMod.nets.tinyFaceDetector.loadFromUri(faceApiUri),
          faceApiMod.nets.faceLandmark68Net.loadFromUri(faceApiUri),
          faceApiMod.nets.faceRecognitionNet.loadFromUri(faceApiUri)
        ]);
        this.faceApiReady = true;

        return true;
      } catch (err) {
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  async processTransferredFrame({
    bitmap,
    imageData,
    width = 480,
    height = 360,
    nowMs = performance.now(),
    referenceEmbedding = null,
    audioMetrics = {},
    timestamp = Date.now()
  } = {}) {
    const t0 = performance.now();
    let inferenceInput = null;
    let faceCount = 0;
    let yaw = 0;
    let pitch = 0;
    let roll = 0;
    let irisOffset = 0;
    let isLookingAway = false;
    let prohibitedObjects = [];
    let identityResult = null;
    let ranLandmarks = false;
    let ranObjects = false;

    try {
      // Draw ImageBitmap onto OffscreenCanvas capped at 480px resolution
      if (bitmap) {
        const canvas = this.getOffscreenCanvas(bitmap.width || width, bitmap.height || height);
        if (canvas && this.offscreenCtx) {
          this.offscreenCtx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          inferenceInput = canvas;
        } else {
          inferenceInput = bitmap;
        }
      } else if (imageData) {
        const canvas = this.getOffscreenCanvas(imageData.width || width, imageData.height || height);
        if (canvas && this.offscreenCtx) {
          this.offscreenCtx.putImageData(imageData, 0, 0);
          inferenceInput = canvas;
        }
      }

      if (!inferenceInput) {
        return null;
      }

      // 1. Face Landmarks (default 5 fps = 200ms)
      if (this.landmarker && this.rateController.shouldRunLandmarks(nowMs)) {
        ranLandmarks = true;
        this.lastVideoTimestampMs = Math.max(this.lastVideoTimestampMs + 1, Math.round(nowMs));
        const mpResult = this.landmarker.detectForVideo(inferenceInput, this.lastVideoTimestampMs);
        faceCount = mpResult?.faceLandmarks ? mpResult.faceLandmarks.length : 0;

        if (faceCount > 0) {
          const primaryLandmarks = mpResult.faceLandmarks[0] || [];
          const primaryMatrix = mpResult.facialTransformationMatrixes?.[0] || null;
          const pose = deriveHeadPoseFromMatrix(primaryMatrix);
          const iris = calculateIrisOffset(primaryLandmarks);

          yaw = pose.yaw;
          pitch = pose.pitch;
          roll = pose.roll;
          irisOffset = iris.irisOffset;
          isLookingAway = iris.isLookingAway || Math.abs(yaw) > 25 || Math.abs(pitch) > 20;
        }
      }

      // 2. Object Detection (default 1 fps = 1000ms, throttles / skips in low-power)
      if (this.objectDetector && this.rateController.shouldRunObjects(nowMs)) {
        ranObjects = true;
        try {
          const predictions = await this.objectDetector.detect(inferenceInput, 10, 0.5);
          for (const pred of predictions || []) {
            const label = (pred.class || '').toLowerCase();
            if (PROHIBITED_OBJECT_CLASSES.has(label) && pred.score >= 0.5) {
              prohibitedObjects.push({
                class: label === 'phone' ? 'cell phone' : label === 'television' ? 'tv' : label,
                score: Number(pred.score.toFixed(3)),
                bbox: pred.bbox
              });
            }
          }
        } catch {
          // Safe fallback on frame decode glitch
        }
      }

      // 3. Biometric Identity Check (~0.2 fps when enrolled)
      if (
        this.faceApiReady &&
        this.faceapi &&
        referenceEmbedding &&
        faceCount === 1 &&
        this.rateController.shouldRunIdentity(nowMs)
      ) {
        try {
          const detectorOptions = new this.faceapi.TinyFaceDetectorOptions({
            inputSize: 224,
            scoreThreshold: 0.45
          });
          const detections = await this.faceapi
            .detectAllFaces(inferenceInput, detectorOptions)
            .withFaceLandmarks()
            .withFaceDescriptors();

          if (detections.length > 0) {
            const liveDescriptor = Array.from(detections[0].descriptor);
            const distance = calculateEuclideanDistance(liveDescriptor, referenceEmbedding);
            const threshold = PROCTOR_THRESHOLDS.maxEmbeddingDistance;
            identityResult = {
              isMatch: distance <= threshold,
              distance,
              faceFound: true,
              faceCount: detections.length,
              threshold
            };
          } else {
            identityResult = {
              isMatch: false,
              distance: 1.0,
              faceFound: false,
              faceCount: 0,
              threshold: PROCTOR_THRESHOLDS.maxEmbeddingDistance
            };
          }
        } catch {
          // Ignore single frame verification error
        }
      }

      const frameCostMs = performance.now() - t0;
      const metrics = this.rateController.recordFrameCost(frameCostMs);

      const detectedEvents = ranLandmarks
        ? this.ruleEngine.evaluate({
            faceCount,
            yaw,
            pitch,
            roll,
            irisOffset,
            isLookingAway,
            objects: prohibitedObjects,
            identityResult,
            audioMetrics,
            timestamp
          })
        : [];

      return {
        ranLandmarks,
        ranObjects,
        telemetry: ranLandmarks
          ? {
              faceCount,
              yaw,
              pitch,
              roll,
              irisOffset,
              isLookingAway,
              objects: prohibitedObjects,
              identityResult
            }
          : null,
        detectedEvents,
        metrics
      };
    } finally {
      if (bitmap && typeof bitmap.close === 'function') {
        try {
          bitmap.close();
        } catch {
          // already closed
        }
      }
    }
  }
}
