/**
 * @file proctor.worker.js
 * Off-Main-Thread AI Proctoring Web Worker
 * - Runs MediaPipe FaceLandmarker (5 fps default), COCO-SSD (1 fps default),
 *   and face-api biometric identity entirely off the main thread using
 *   transferred ImageBitmap + OffscreenCanvas (<= 480 px).
 * - Auto-throttles FPS when per-frame inference exceeds 120 ms.
 * - Supports low-power mode toggle, tab-hidden pause/resume, and rule escalation.
 */

import { WorkerVisionHost } from './proctorWorkerEngine.js';

const host = new WorkerVisionHost();
let warmupCompleted = false;
let isPaused = false;

self.onmessage = async function (e) {
  const { type, payload } = e.data || {};

  if (type === 'WARMUP_VISION_MODELS') {
    if (warmupCompleted) {
      self.postMessage({ type: 'WARMUP_COMPLETE', cached: true, durationMs: 0 });
      return;
    }
    const start = Date.now();
    const assetsToWarm = payload?.assetUrls || [
      '/models/mediapipe/face_landmarker.task',
      '/models/coco-ssd/model.json',
      '/models/face-api/tiny_face_detector_model-weights_manifest.json',
      '/models/face-api/face_landmark_68_model-weights_manifest.json',
      '/models/face-api/face_recognition_model-weights_manifest.json'
    ];

    let warmedCount = 0;
    if (typeof fetch === 'function') {
      await Promise.allSettled(
        assetsToWarm.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'force-cache' });
            if (res.ok) warmedCount += 1;
          } catch {
            // Ignore warm-up errors in offline / test contexts
          }
        })
      );
    }
    warmupCompleted = true;
    self.postMessage({
      type: 'WARMUP_COMPLETE',
      warmedCount,
      durationMs: Date.now() - start
    });
    return;
  }

  if (type === 'INIT_MODELS') {
    try {
      await host.initModels(payload || {});
      self.postMessage({
        type: 'MODELS_READY',
        metrics: host.rateController.getMetrics()
      });
    } catch (err) {
      self.postMessage({
        type: 'MODELS_ERROR',
        error: err?.message || 'Failed to load proctoring models in Web Worker'
      });
    }
    return;
  }

  if (type === 'SET_LOW_POWER_MODE') {
    host.rateController.setLowPowerMode(Boolean(payload?.enabled));
    self.postMessage({
      type: 'RATE_METRICS_UPDATED',
      metrics: host.rateController.getMetrics()
    });
    return;
  }

  if (type === 'PAUSE_DETECTION') {
    isPaused = true;
    host.ruleEngine.pause();
    self.postMessage({ type: 'DETECTION_PAUSED' });
    return;
  }

  if (type === 'RESUME_DETECTION') {
    isPaused = false;
    host.rateController.resetTimers();
    self.postMessage({
      type: 'DETECTION_RESUMED',
      metrics: host.rateController.getMetrics()
    });
    return;
  }

  if (type === 'RESET') {
    host.ruleEngine.reset();
    host.rateController.resetTimers();
    isPaused = false;
    self.postMessage({ type: 'RESET_COMPLETE' });
    return;
  }

  if (type === 'PROCESS_FRAME') {
    if (isPaused) {
      if (payload?.bitmap?.close) {
        try { payload.bitmap.close(); } catch {}
      }
      return;
    }

    const result = await host.processTransferredFrame(payload || {});
    if (result) {
      self.postMessage({
        type: 'FRAME_RESULT',
        ...result
      });
    }
    return;
  }

  // Legacy synchronous rule evaluation message compatibility
  if (type === 'ANALYZE_PROCTOR_DATA') {
    const detectedEvents = host.ruleEngine.evaluate(payload || {});
    self.postMessage({
      type: 'PROCTOR_EVALUATION',
      detectedEvents,
      timestamp: payload?.timestamp || Date.now()
    });
  }
};
