/**
 * @file useProctor.js
 * Comprehensive React Hook for AI Proctoring Engine
 * Monitors:
 * 1. Browser Behaviour: tab switch, window blur, fullscreen exit, copy/cut/paste,
 *    right-click, devtools shortcuts, window resize / extra-monitor suspicion, virtual camera check.
 * 2. Typing Pattern Anomalies: large paste burst, uniform keystroke timing, implausibly fast answers.
 * 3. AI-Generated Text Risk Indicator: burstiness heuristic + LLM classifier (risk indicator only).
 * 4. Web Audio API Checks: speech in write mode, lips moving with no audio, two-speaker formant heuristic.
 * 5. Time-Decayed Integrity Score (0-100) & integrityStatus (GREEN/YELLOW/ORANGE/RED).
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { proctorConfigs, calculateTimeDecayedIntegrityScore } from '../config/proctorConfig.js';
import { proctorAPI, sessionAPI } from '../services/api.js';
import SimplePeer from '../services/simplePeer.js';
import { computeCappedDimensions } from '../workers/proctorWorkerEngine.js';

export const SNAPSHOT_MAX_DIM = 480;
export const SNAPSHOT_JPEG_QUALITY = 0.6;
export const EVENT_BATCH_INTERVAL_MS = 2000;

/**
 * Captures & compresses a video frame into JPEG (quality 0.6) capped at <= 480 px.
 */
export function compressVideoSnapshot(video, canvas, maxDim = SNAPSHOT_MAX_DIM, quality = SNAPSHOT_JPEG_QUALITY) {
  if (!video || !canvas) return null;
  if (video.readyState !== undefined && video.readyState < 2) return null;
  const srcW = video.videoWidth || canvas.width || 480;
  const srcH = video.videoHeight || canvas.height || 360;
  const { width, height } = computeCappedDimensions(srcW, srcH, maxDim);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export function useProctor({
  videoRef,
  sessionId,
  referenceEmbedding = null,
  isEnabled = true,
  hasCameraConsent = true,
  isWriteMode = false, // True when candidate is typing code / text answers
  socket = null,
  onWarning = null
}) {
  const [isRunning, setIsRunning] = useState(false);
  const [isModelsLoading, setIsModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState(null);
  const [isLowPerformanceMode, setIsLowPerformanceMode] = useState(false);
  const [isLowPowerMode, setIsLowPowerModeState] = useState(false);
  const isLowPowerModeRef = useRef(false);
  const isLowPerformanceModeRef = useRef(false);

  // Tab hidden detection pause & return camera check state
  const [isDetectionPaused, setIsDetectionPaused] = useState(false);
  const isDetectionPausedRef = useRef(false);
  const [cameraCheckStatus, setCameraCheckStatus] = useState('idle'); // 'idle' | 'checking' | 'passed' | 'failed'

  // Live proctor debug telemetry
  const [proctorDebugStats, setProctorDebugStats] = useState({
    frameCostMs: 0,
    avgFrameCostMs: 0,
    p95FrameCostMs: 0,
    mainThreadTaskMs: 0,
    mainThreadUnder50msPct: 100,
    landmarkFps: 5,
    objectFps: 1,
    throttleLevel: 0,
    isThrottled: false,
    isLowPowerMode: false,
    isDetectionPaused: false,
    cameraCheckStatus: 'idle',
    batchedEventsPending: 0,
    framesProcessed: 0,
    slowFramesCount: 0,
    inferenceLocation: 'web-worker-offscreen'
  });

  const [latestWarning, setLatestWarning] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [violationCounts, setViolationCounts] = useState({ yellow: 0, orange: 0, red: 0 });
  const [integrityScore, setIntegrityScore] = useState(100);
  const [integrityStatus, setIntegrityStatus] = useState('GREEN');

  // Dynamic real-time biometric & gaze tracking state
  const [liveFaceInFrame, setLiveFaceInFrame] = useState(true);
  const [liveGaze, setLiveGaze] = useState('centered'); // 'centered' | 'looking_away' | 'no_face'
  const [liveEyeFocus, setLiveEyeFocus] = useState(95);

  // Focus & Tab Tracking Metrics
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [focusStatus, setFocusStatus] = useState('focused'); // 'focused' | 'tab_switched' | 'window_out_of_focus'
  const [facePresenceStatus, setFacePresenceStatus] = useState('face_detected'); // 'face_detected' | 'face_missing' | 'multiple_faces'
  const [cameraAvailable, setCameraAvailable] = useState(true);
  const [micAvailable, setMicAvailable] = useState(true);
  const [facePresencePct, setFacePresencePct] = useState(100);
  const [focusRetentionPct, setFocusRetentionPct] = useState(100);
  const [trustDeductions, setTrustDeductions] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [isFaceMissingLong, setIsFaceMissingLong] = useState(false);

  const sessionStartTimeRef = useRef(Date.now());
  const focusLossStartTimeRef = useRef(null);
  const focusLossTypeRef = useRef(null);
  const totalFocusLossMsRef = useRef(0);
  const totalFacePresentMsRef = useRef(0);
  const lastFaceCheckTimeRef = useRef(Date.now());
  const faceMissingStartTimeRef = useRef(null);
  const lastFaceWarningTimeRef = useRef(0);

  // Recruiter Session Control state (warning, pause, terminate)
  const [sessionControlState, setSessionControlState] = useState({
    status: 'in_progress', // 'in_progress' | 'paused' | 'terminated'
    reason: '',
    message: '',
    activeWarning: null
  });

  const workerRef = useRef(null);
  const canvasRef = useRef(null);
  const samplingIntervalRef = useRef(null);
  const lastEmitTimeRef = useRef({});
  const activeStreamRef = useRef(null);

  // Rolling 10-second MediaRecorder buffer
  const rollingMediaRecorderRef = useRef(null);
  const rollingChunksRef = useRef([]);

  // Audio Context & Analyser references
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const audioSourceRef = useRef(null);
  const spectralCentroidsRef = useRef([]);

  // Keystroke dynamics tracking references
  const keystrokeTimestampsRef = useRef([]);
  const lastKeystrokeEvalRef = useRef(0);

  // Vision worker scheduling & batching refs (zero ML on main thread)
  const lastFrameDispatchRef = useRef(0);
  const currentLandmarkIntervalRef = useRef(200); // 5 fps default
  const isWorkerBusyRef = useRef(false);
  const rVFCIdRef = useRef(null);
  const mainThreadSamplesRef = useRef([]);
  const eventBatchQueueRef = useRef([]);
  const emitProctorEventRef = useRef(null);
  const modelsReadyRef = useRef(false);

  // Trigger off-main-thread Web Worker model initialization ONLY after camera consent
  const initModels = useCallback(async () => {
    if (!hasCameraConsent) {
      setIsModelsLoading(false);
      return;
    }
    setIsModelsLoading(true);
    setModelsError(null);
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'WARMUP_VISION_MODELS' });
      workerRef.current.postMessage({ type: 'INIT_MODELS' });
    } else {
      setIsModelsLoading(false);
    }
  }, [hasCameraConsent]);

  const setLowPowerMode = useCallback((enabled) => {
    const next = Boolean(enabled);
    isLowPowerModeRef.current = next;
    setIsLowPowerModeState(next);
    isLowPerformanceModeRef.current = next;
    setIsLowPerformanceMode(next);
    if (workerRef.current) {
      workerRef.current.postMessage({
        type: 'SET_LOW_POWER_MODE',
        payload: { enabled: next }
      });
    }
    setProctorDebugStats((prev) => ({
      ...prev,
      isLowPowerMode: next,
      landmarkFps: next ? 1 : prev.landmarkFps,
      objectFps: next ? 0 : prev.objectFps
    }));
  }, []);

  const toggleLowPowerMode = useCallback(() => {
    setLowPowerMode(!isLowPowerModeRef.current);
  }, [setLowPowerMode]);

  useEffect(() => {
    return () => {
      if (activeStreamRef.current) {
        try {
          activeStreamRef.current.getTracks().forEach((track) => {
            try { track.stop(); } catch (e) {}
          });
        } catch (e) {}
        activeStreamRef.current = null;
      }
    };
  }, []);

  // Initialize hidden capture Canvas (max 480 px) for snapshots & ImageBitmap fallback
  useEffect(() => {
    if (!canvasRef.current && typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = SNAPSHOT_MAX_DIM;
      canvas.height = 360;
      canvasRef.current = canvas;
    }
  }, []);

  // Helper to capture a compressed JPEG snapshot (quality 0.6, capped <= 480 px)
  const captureSnapshot = useCallback(() => {
    if (!videoRef?.current || !canvasRef.current) return null;
    try {
      return compressVideoSnapshot(
        videoRef.current,
        canvasRef.current,
        SNAPSHOT_MAX_DIM,
        SNAPSHOT_JPEG_QUALITY
      );
    } catch (e) {
      return null;
    }
  }, [videoRef]);

  // Helper to record trust deductions and audit log entries
  const applyTrustDeduction = useCallback((reason, points, eventType, durationMs = 0, metadata = {}) => {
    setTrustDeductions((prev) => [
      ...prev,
      { reason, points, timestamp: new Date().toISOString() }
    ]);

    const newEntry = {
      eventType,
      severity: points >= 10 ? 'WARNING' : 'INFO',
      durationMs,
      deduction: points,
      source: metadata?.source || 'vision',
      timestamp: new Date().toISOString(),
      metadata: { ...metadata, reason }
    };

    setAuditLog((prev) => [newEntry, ...prev.slice(0, 49)]);

    if (sessionId) {
      sessionAPI.recordAuditEvent(sessionId, newEntry).catch(() => {});
    }
  }, [sessionId]);

  const uploadProctorEvidence = useCallback(
    (payload) => {
      if (!sessionId || (payload.severity !== 'orange' && payload.severity !== 'red')) return;
      try {
        const tenSecondsAgo = Date.now() - 10000;
        const recentChunks = rollingChunksRef.current
          .filter((c) => c.timestamp >= tenSecondsAgo && c.data && c.data.size > 0)
          .map((c) => c.data);

        const formData = new FormData();
        formData.append('sessionId', sessionId);
        formData.append('alertId', `alert_${Date.now()}`);
        formData.append('eventType', payload.type);
        formData.append('severity', payload.severity);
        formData.append('durationSeconds', '10');
        if (payload.snapshot) {
          formData.append('snapshot', payload.snapshot);
        }

        if (recentChunks.length > 0 && typeof Blob !== 'undefined') {
          const mimeType =
            typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
              ? 'video/webm'
              : 'video/mp4';
          const videoBlob = new Blob(recentChunks, { type: mimeType });
          formData.append('videoBuffer', videoBlob, `alert_${Date.now()}.webm`);
        }

        proctorAPI.uploadEvidence(formData).catch((err) => {
          console.warn('Evidence upload notice:', err.message);
        });
      } catch (e) {
        console.warn('Evidence packaging notice:', e);
      }
    },
    [sessionId]
  );

  // Flush queued non-red proctor events every 2 seconds
  const flushEventBatch = useCallback(() => {
    const queue = eventBatchQueueRef.current;
    if (!queue || queue.length === 0) return;

    const batch = queue.splice(0, queue.length);
    setProctorDebugStats((prev) => ({ ...prev, batchedEventsPending: 0 }));

    if (socket && socket.connected) {
      socket.emit('proctor:events_batch', {
        sessionId,
        events: batch
      });
    }

    batch.forEach((ev) => {
      if (ev.severity === 'orange') {
        uploadProctorEvidence(ev);
      }
    });
  }, [sessionId, socket, uploadProctorEvidence]);

  useEffect(() => {
    if (!isEnabled) return;
    const batchInterval = setInterval(flushEventBatch, EVENT_BATCH_INTERVAL_MS);
    return () => {
      clearInterval(batchInterval);
      flushEventBatch();
    };
  }, [isEnabled, flushEventBatch]);

  // Dispatch proctor event: RED events flush immediately, non-red events batch every 2s
  const emitProctorEvent = useCallback(
    (eventData) => {
      if (!sessionId || !eventData?.type) return;

      const now = Date.now();
      const lastSent = lastEmitTimeRef.current[eventData.type] || 0;
      if (now - lastSent < 1500 && eventData.severity === 'yellow') {
        return;
      }
      lastEmitTimeRef.current[eventData.type] = now;

      const snapshot = captureSnapshot();
      const payload = {
        sessionId,
        type: eventData.type,
        severity: eventData.severity,
        confidence: eventData.confidence ?? 0.9,
        durationMs: eventData.durationMs || 0,
        source: eventData.source || 'vision',
        metadata: {
          ...(eventData.metadata || {}),
          source: eventData.source || 'vision'
        },
        snapshot,
        timestamp: eventData.timestamp || new Date().toISOString()
      };

      // RED events bypass the 2-second batch queue and send immediately
      if (payload.severity === 'red') {
        if (socket && socket.connected) {
          socket.emit('proctor:event', payload);
        }
        uploadProctorEvidence(payload);
        return;
      }

      // Queue yellow/orange events for the 2-second batch flush
      eventBatchQueueRef.current.push(payload);
      setProctorDebugStats((prev) => ({
        ...prev,
        batchedEventsPending: eventBatchQueueRef.current.length
      }));
    },
    [sessionId, socket, captureSnapshot, uploadProctorEvidence]
  );

  emitProctorEventRef.current = emitProctorEvent;

  // Initialize Off-Main-Thread Vision & Rules Web Worker
  useEffect(() => {
    if (!isEnabled || typeof window === 'undefined') return;

    try {
      const worker = new Worker(new URL('../workers/proctor.worker.js', import.meta.url), {
        type: 'module'
      });

      worker.onmessage = (e) => {
        const msg = e.data || {};
        const { type } = msg;

        if (type === 'MODELS_READY') {
          modelsReadyRef.current = true;
          setIsModelsLoading(false);
          setModelsError(null);
          if (msg.metrics) {
            currentLandmarkIntervalRef.current = msg.metrics.landmarkIntervalMs || 200;
            setProctorDebugStats((prev) => ({ ...prev, ...msg.metrics }));
          }
          return;
        }

        if (type === 'MODELS_ERROR') {
          modelsReadyRef.current = false;
          setModelsError(msg.error || 'Proctor vision models failed to load in worker');
          setIsModelsLoading(false);
          return;
        }

        if (type === 'RATE_METRICS_UPDATED' && msg.metrics) {
          currentLandmarkIntervalRef.current = msg.metrics.landmarkIntervalMs || 200;
          setProctorDebugStats((prev) => ({ ...prev, ...msg.metrics }));
          return;
        }

        if (type === 'FRAME_RESULT') {
          isWorkerBusyRef.current = false;
          const { telemetry, detectedEvents = [], metrics } = msg;

          if (telemetry) {
            const faceCount = telemetry.faceCount || 0;
            const hasFace = faceCount > 0;
            const isLookingAway = Boolean(telemetry.isLookingAway);

            setLiveFaceInFrame(hasFace);
            setLiveGaze(
              faceCount === 0 ? 'no_face' : isLookingAway ? 'looking_away' : 'centered'
            );
            setLiveEyeFocus(faceCount === 0 ? 0 : isLookingAway ? 40 : 95);
            setFacePresenceStatus(
              faceCount === 0
                ? 'face_missing'
                : faceCount > 1
                ? 'multiple_faces'
                : 'face_detected'
            );

            if (faceCount === 0) {
              if (!faceMissingStartTimeRef.current) {
                faceMissingStartTimeRef.current = Date.now();
              }
              if (Date.now() - faceMissingStartTimeRef.current >= 3000) {
                setIsFaceMissingLong(true);
              }
            } else {
              faceMissingStartTimeRef.current = null;
              setIsFaceMissingLong(false);
              totalFacePresentMsRef.current += currentLandmarkIntervalRef.current || 200;
            }
          }

          if (metrics) {
            currentLandmarkIntervalRef.current = metrics.landmarkIntervalMs || 200;
            const autoThrottled = Boolean(metrics.isAutoThrottled);
            if ((autoThrottled || metrics.isLowPowerMode) !== isLowPerformanceModeRef.current) {
              const nextLowPerf = autoThrottled || metrics.isLowPowerMode;
              isLowPerformanceModeRef.current = nextLowPerf;
              setIsLowPerformanceMode(nextLowPerf);
              if (autoThrottled && !isLowPowerModeRef.current) {
                setLatestWarning({
                  type: 'LOW_PERFORMANCE_MODE',
                  severity: 'yellow',
                  message: `⚡ Adaptive Throttle Active: Worker frame time exceeded 120ms (${metrics.frameCostMs}ms). Automatically throttled detection to ${metrics.landmarkFps} fps.`,
                  timestamp: new Date().toISOString()
                });
              }
            }
            setProctorDebugStats((prev) => ({
              ...prev,
              ...metrics,
              isDetectionPaused: isDetectionPausedRef.current
            }));
          }

          if (detectedEvents.length > 0 && emitProctorEventRef.current) {
            detectedEvents.forEach((event) => emitProctorEventRef.current(event));
          }
          return;
        }

        if (type === 'PROCTOR_EVALUATION' && msg.detectedEvents?.length > 0) {
          msg.detectedEvents.forEach((event) => emitProctorEventRef.current?.(event));
        }
      };

      workerRef.current = worker;
      setIsRunning(true);

      if (hasCameraConsent) {
        worker.postMessage({ type: 'WARMUP_VISION_MODELS' });
        worker.postMessage({ type: 'INIT_MODELS' });
      } else {
        setIsModelsLoading(false);
      }
    } catch (err) {
      console.warn('Failed to start proctor Web Worker:', err);
      setModelsError(err.message || 'Failed to initialize proctoring worker');
      setIsModelsLoading(false);
    }

    return () => {
      isWorkerBusyRef.current = false;
      modelsReadyRef.current = false;
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      setIsRunning(false);
    };
  }, [isEnabled, hasCameraConsent]);

  // Initialize Web Audio API Analyser connected to active video/audio stream
  useEffect(() => {
    if (!isEnabled || typeof window === 'undefined') return;

    const setupAudioAnalyser = () => {
      try {
        const stream = videoRef?.current?.srcObject;
        if (!stream || stream.getAudioTracks().length === 0) return;

        if (!audioContextRef.current) {
          const AudioContextClass = window.AudioContext || window.webkitAudioContext;
          if (AudioContextClass) {
            audioContextRef.current = new AudioContextClass();
            analyserRef.current = audioContextRef.current.createAnalyser();
            analyserRef.current.fftSize = 256;
          }
        }

        if (audioContextRef.current && analyserRef.current && !audioSourceRef.current) {
          audioSourceRef.current = audioContextRef.current.createMediaStreamSource(stream);
          audioSourceRef.current.connect(analyserRef.current);
        }
      } catch (e) {
        // Audio analyser setup fallback
      }
    };

    setupAudioAnalyser();

    return () => {
      if (audioSourceRef.current) {
        audioSourceRef.current.disconnect();
        audioSourceRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
    };
  }, [isEnabled, videoRef]);

  // Check Virtual Camera device labels
  useEffect(() => {
    if (!isEnabled || typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }

    const checkVirtualCameraDevices = async () => {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter((d) => d.kind === 'videoinput');
        const virtualKeywords = proctorConfigs.thresholds.browser?.virtualCameraKeywords || [
          'obs',
          'virtual',
          'manycam',
          'v4l2loopback',
          'droidcam',
          'fake',
          'camo',
          'xsplit',
          'ndi'
        ];

        for (const dev of videoDevices) {
          const label = (dev.label || '').toLowerCase();
          if (virtualKeywords.some((keyword) => label.includes(keyword))) {
            emitProctorEvent({
              type: 'VIRTUAL_CAMERA',
              severity: 'orange',
              confidence: 0.98,
              metadata: { deviceLabel: dev.label, deviceId: dev.deviceId }
            });
            break;
          }
        }
      } catch (err) {
        // Device check ignored
      }
    };

    checkVirtualCameraDevices();
  }, [isEnabled, emitProctorEvent]);

  // Camera health verification helper executed when tab returns from hidden state
  const performCameraCheck = useCallback(() => {
    setCameraCheckStatus('checking');
    const video = videoRef?.current;
    const vTrack = video?.srcObject?.getVideoTracks?.()?.[0];
    const camLive = Boolean(
      video &&
      vTrack &&
      vTrack.readyState === 'live' &&
      vTrack.enabled &&
      !vTrack.muted &&
      video.readyState >= 2
    );

    setCameraAvailable(camLive);
    const nextStatus = camLive ? 'passed' : 'failed';
    setCameraCheckStatus(nextStatus);
    setProctorDebugStats((prev) => ({
      ...prev,
      cameraCheckStatus: nextStatus
    }));

    return camLive;
  }, [videoRef]);

  // -------------------------------------------------------------
  // Off-Main-Thread Frame Capture & Transfer Loop (ImageBitmap -> Worker + OffscreenCanvas)
  // Default: 5 fps landmarks (200ms), 1 fps objects (1000ms) inside worker.
  // Pauses cleanly when tab is hidden; resumes with camera check on return.
  // -------------------------------------------------------------
  const isAnalyzingRef = useRef(false);

  const runVisionSampling = useCallback(
    async (nowMs = performance.now()) => {
      if (isDetectionPausedRef.current || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }

      const video = videoRef?.current;
      const worker = workerRef?.current;

      const hasActiveVideoTrack = Boolean(
        video?.srcObject &&
        video.srcObject.getVideoTracks &&
        video.srcObject.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)
      );

      // If camera is disconnected, turned off, closed, or not producing frames
      if (!video || !hasActiveVideoTrack || video.readyState < 2) {
        setCameraAvailable(false);
        setLiveFaceInFrame(false);
        setLiveGaze('no_face');
        setLiveEyeFocus(0);
        setFacePresenceStatus('face_missing');
        if (!faceMissingStartTimeRef.current) {
          faceMissingStartTimeRef.current = Date.now();
        }
        if (Date.now() - faceMissingStartTimeRef.current >= 1500) {
          setIsFaceMissingLong(true);
        }
        return;
      }

      setCameraAvailable(true);

      if (!worker || isModelsLoading || modelsError || isWorkerBusyRef.current) {
        return;
      }

      const targetInterval = currentLandmarkIntervalRef.current || 200;
      if (lastFrameDispatchRef.current > 0 && nowMs - lastFrameDispatchRef.current < targetInterval) {
        return;
      }

      if (isAnalyzingRef.current) return;
      isAnalyzingRef.current = true;
      const tMainStart = performance.now();

      try {
        lastFrameDispatchRef.current = nowMs;

        // Track media stream end events
        if (video.srcObject && video.srcObject !== activeStreamRef.current) {
          activeStreamRef.current = video.srcObject;
          const tracks = video.srcObject.getVideoTracks();
          tracks.forEach((track) => {
            track.onended = () => {
              emitProctorEvent({
                type: 'DEVICE_DISCONNECTED',
                severity: 'orange',
                confidence: 1.0,
                metadata: { reason: 'Camera track ended' }
              });
            };
          });
        }

        // Lightweight Web Audio RMS & Two-Speaker Spectral Centroid (~0.2ms)
        let audioVolume = 0;
        let speechDetected = false;
        let twoSpeakerVariance = 0;

        if (analyserRef.current) {
          const bufferLength = analyserRef.current.frequencyBinCount;
          const dataArray = new Uint8Array(bufferLength);
          analyserRef.current.getByteFrequencyData(dataArray);

          let sum = 0;
          let weightedSum = 0;
          for (let i = 0; i < bufferLength; i++) {
            sum += dataArray[i];
            weightedSum += dataArray[i] * i;
          }

          const avgVolume = sum / bufferLength;
          audioVolume = Number((avgVolume / 128).toFixed(3));
          speechDetected =
            audioVolume >= (proctorConfigs.thresholds.audio?.speechThresholdRatio || 0.16);

          if (speechDetected && sum > 0) {
            const centroid = weightedSum / sum;
            spectralCentroidsRef.current.push(centroid);
            if (spectralCentroidsRef.current.length > 8) {
              spectralCentroidsRef.current.shift();
            }

            if (spectralCentroidsRef.current.length >= 4) {
              const centroids = spectralCentroidsRef.current;
              const meanCentroid = centroids.reduce((a, b) => a + b, 0) / centroids.length;
              const variance =
                centroids.reduce((acc, c) => acc + Math.pow(c - meanCentroid, 2), 0) /
                centroids.length;
              twoSpeakerVariance = Number((variance / (meanCentroid || 1)).toFixed(3));
            }
          }
        }

        // Capture frame capped at <= 480px and transfer zero-copy ImageBitmap to Worker
        const srcW = video.videoWidth || 480;
        const srcH = video.videoHeight || 360;
        const capped = computeCappedDimensions(srcW, srcH, SNAPSHOT_MAX_DIM);

        let transferredBitmap = null;
        if (typeof createImageBitmap === 'function') {
          try {
            transferredBitmap = await createImageBitmap(video, {
              resizeWidth: capped.width,
              resizeHeight: capped.height,
              resizeQuality: 'low'
            });
          } catch {
            // Fallback: plain ImageBitmap without resize options
            transferredBitmap = await createImageBitmap(video).catch(() => null);
          }
        }

        const audioMetrics = {
          volume: audioVolume,
          speechDetected,
          twoSpeakerVariance,
          isWriteMode
        };

        if (transferredBitmap) {
          isWorkerBusyRef.current = true;
          worker.postMessage(
            {
              type: 'PROCESS_FRAME',
              payload: {
                bitmap: transferredBitmap,
                width: capped.width,
                height: capped.height,
                nowMs,
                referenceEmbedding,
                audioMetrics,
                timestamp: Date.now()
              }
            },
            [transferredBitmap]
          );
        } else if (canvasRef.current) {
          // Canvas ImageData fallback for environments without createImageBitmap
          const canvas = canvasRef.current;
          canvas.width = capped.width;
          canvas.height = capped.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, capped.width, capped.height);
            const imageData = ctx.getImageData(0, 0, capped.width, capped.height);
            isWorkerBusyRef.current = true;
            worker.postMessage({
              type: 'PROCESS_FRAME',
              payload: {
                imageData,
                width: capped.width,
                height: capped.height,
                nowMs,
                referenceEmbedding,
                audioMetrics,
                timestamp: Date.now()
              }
            });
          }
        }

        // Track main-thread per-frame capture cost (target: < 50ms in >95% frames)
        const mainThreadCost = Number((performance.now() - tMainStart).toFixed(2));
        mainThreadSamplesRef.current.push(mainThreadCost);
        if (mainThreadSamplesRef.current.length > 200) {
          mainThreadSamplesRef.current.shift();
        }
        const under50 = mainThreadSamplesRef.current.filter((ms) => ms < 50).length;
        const under50Pct = Number(
          ((under50 / mainThreadSamplesRef.current.length) * 100).toFixed(1)
        );
        setProctorDebugStats((prev) => ({
          ...prev,
          mainThreadTaskMs: mainThreadCost,
          mainThreadUnder50msPct: under50Pct
        }));
      } catch (err) {
        isWorkerBusyRef.current = false;
      } finally {
        isAnalyzingRef.current = false;
      }
    },
    [videoRef, isModelsLoading, modelsError, isWriteMode, referenceEmbedding, emitProctorEvent]
  );

  // Sampling driver using requestVideoFrameCallback + adaptive interval timer
  useEffect(() => {
    if (!isRunning || !isEnabled || isModelsLoading || modelsError || isDetectionPaused) {
      if (samplingIntervalRef.current) clearInterval(samplingIntervalRef.current);
      return;
    }

    let isCancelled = false;
    const video = videoRef?.current;

    if (video && typeof video.requestVideoFrameCallback === 'function') {
      const onFrame = (now) => {
        if (isCancelled) return;
        runVisionSampling(now);
        if (videoRef?.current && typeof videoRef.current.requestVideoFrameCallback === 'function') {
          rVFCIdRef.current = videoRef.current.requestVideoFrameCallback(onFrame);
        }
      };
      rVFCIdRef.current = video.requestVideoFrameCallback(onFrame);
    }

    // Precision heartbeat matching 5 fps (200ms) base rate to guarantee frame cadence
    samplingIntervalRef.current = setInterval(() => {
      if (isCancelled) return;
      runVisionSampling(performance.now());
    }, 200);

    return () => {
      isCancelled = true;
      if (video && rVFCIdRef.current && typeof video.cancelVideoFrameCallback === 'function') {
        video.cancelVideoFrameCallback(rVFCIdRef.current);
      }
      if (samplingIntervalRef.current) {
        clearInterval(samplingIntervalRef.current);
        samplingIntervalRef.current = null;
      }
    };
  }, [isRunning, isEnabled, isModelsLoading, modelsError, isDetectionPaused, runVisionSampling, videoRef]);

  // ----------------------------------------------------------------
  // Browser-Behaviour Listeners (Tab switch pause + return camera check, blur, fullscreen, devtools)
  // ----------------------------------------------------------------
  useEffect(() => {
    if (!isEnabled || typeof window === 'undefined') return;

    // 1. Tab Switch (visibilitychange): pause detection when hidden, camera check on return
    const handleVisibilityChange = () => {
      if (document.hidden) {
        focusLossStartTimeRef.current = Date.now();
        focusLossTypeRef.current = 'TAB_SWITCH';
        setFocusStatus('tab_switched');

        // Pause detection while tab is hidden
        isDetectionPausedRef.current = true;
        setIsDetectionPaused(true);
        setCameraCheckStatus('idle');
        if (workerRef.current) {
          workerRef.current.postMessage({ type: 'PAUSE_DETECTION' });
        }
        setProctorDebugStats((prev) => ({
          ...prev,
          isDetectionPaused: true,
          cameraCheckStatus: 'idle'
        }));
      } else {
        // Returned to tab -> resume with a camera check!
        const camOk = performCameraCheck();
        isDetectionPausedRef.current = false;
        setIsDetectionPaused(false);
        if (workerRef.current) {
          workerRef.current.postMessage({ type: 'RESUME_DETECTION' });
        }
        setProctorDebugStats((prev) => ({
          ...prev,
          isDetectionPaused: false,
          cameraCheckStatus: camOk ? 'passed' : 'failed'
        }));

        if (focusLossStartTimeRef.current) {
          const durationMs = Date.now() - focusLossStartTimeRef.current;
          totalFocusLossMsRef.current += durationMs;
          const durationSec = (durationMs / 1000).toFixed(1);

          setTabSwitchCount((prev) => {
            const newCount = prev + 1;
            const points = newCount === 1 ? 3 : newCount === 2 ? 6 : 10;
            applyTrustDeduction(
              `Tab switch #${newCount} (${durationSec}s away)`,
              points,
              'TAB_SWITCH',
              durationMs,
              { count: newCount, durationMs }
            );

            setLatestWarning({
              type: 'TAB_SWITCH',
              severity: newCount > 1 ? 'orange' : 'yellow',
              message: `⚠️ Tab Switched: You left the interview window for ${durationSec}s. ${
                camOk ? 'Camera check verified on return.' : 'Camera verification needed on return.'
              } (Logged #${newCount})`,
              timestamp: new Date().toISOString()
            });

            return newCount;
          });

          emitProctorEvent({
            type: 'TAB_SWITCH',
            severity: 'yellow',
            confidence: 1.0,
            durationMs,
            metadata: {
              reason: `Candidate returned after tab switch (${durationSec}s)`,
              cameraCheckPassed: camOk,
              durationMs
            }
          });

          focusLossStartTimeRef.current = null;
          focusLossTypeRef.current = null;
        }
        setFocusStatus('focused');
      }
    };

    // 2. Window Blur (lost focus to other applications / minimized)
    const handleWindowBlur = () => {
      if (!document.hidden && !focusLossStartTimeRef.current) {
        focusLossStartTimeRef.current = Date.now();
        focusLossTypeRef.current = 'WINDOW_BLUR';
        setFocusStatus('window_out_of_focus');
      }
    };

    const handleWindowFocus = () => {
      if (focusLossStartTimeRef.current && focusLossTypeRef.current === 'WINDOW_BLUR') {
        const durationMs = Date.now() - focusLossStartTimeRef.current;
        totalFocusLossMsRef.current += durationMs;
        const durationSec = (durationMs / 1000).toFixed(1);

        setTabSwitchCount((prev) => {
          const newCount = prev + 1;
          const points = newCount === 1 ? 2 : 5;
          applyTrustDeduction(
            `Window lost focus #${newCount} (${durationSec}s)`,
            points,
            'WINDOW_BLUR',
            durationMs,
            { count: newCount, durationMs }
          );

          setLatestWarning({
            type: 'WINDOW_BLUR',
            severity: 'yellow',
            message: `⚠️ Window Out of Focus: Interview window lost focus for ${durationSec}s. (Logged #${newCount})`,
            timestamp: new Date().toISOString()
          });

          return newCount;
        });

        emitProctorEvent({
          type: 'WINDOW_BLUR',
          severity: 'yellow',
          confidence: 1.0,
          durationMs,
          metadata: {
            reason: `Interview window regained focus after ${durationSec}s`,
            durationMs
          }
        });

        focusLossStartTimeRef.current = null;
        focusLossTypeRef.current = null;
      }
      setFocusStatus('focused');
    };

    // 3. Mandatory Fullscreen Exit
    const handleFullscreenChange = () => {
      const activeFullscreen = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFullscreen);

      if (!activeFullscreen) {
        emitProctorEvent({
          type: 'FULLSCREEN_EXIT',
          severity: 'orange',
          confidence: 1.0,
          metadata: { reason: 'Fullscreen mode exited by candidate' }
        });
      }
    };

    // 4. Copy / Cut / Paste Actions
    const handleCopy = () => {
      emitProctorEvent({
        type: 'CLIPBOARD_ACTION',
        severity: 'yellow',
        confidence: 1.0,
        metadata: { action: 'copy' }
      });
    };

    const handleCut = () => {
      emitProctorEvent({
        type: 'CLIPBOARD_ACTION',
        severity: 'yellow',
        confidence: 1.0,
        metadata: { action: 'cut' }
      });
    };

    const handlePaste = (e) => {
      const pastedData = e.clipboardData?.getData('text') || '';
      const charCount = pastedData.length;
      if (charCount >= (proctorConfigs.thresholds.browser?.largePasteChars || 80)) {
        emitProctorEvent({
          type: 'TYPING_ANOMALY_LARGE_PASTE',
          severity: 'orange',
          confidence: 0.95,
          metadata: {
            charCount,
            preview: pastedData.slice(0, 50)
          }
        });
      } else {
        emitProctorEvent({
          type: 'CLIPBOARD_ACTION',
          severity: 'yellow',
          confidence: 0.9,
          metadata: { action: 'paste', charCount }
        });
      }
    };

    // 5. Context Menu / Right-Click restriction
    const handleContextMenu = (e) => {
      e.preventDefault();
      emitProctorEvent({
        type: 'RIGHT_CLICK',
        severity: 'yellow',
        confidence: 1.0,
        metadata: { reason: 'Right-click context menu restricted' }
      });
    };

    // 6. DevTools Shortcuts & Keystroke Dynamics
    const handleKeyDown = (e) => {
      const isF12 = e.key === 'F12' || e.keyCode === 123;
      const isCtrlShiftI =
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        ['I', 'i', 'J', 'j', 'C', 'c'].includes(e.key);
      const isCtrlU = (e.ctrlKey || e.metaKey) && ['U', 'u'].includes(e.key);

      if (isF12 || isCtrlShiftI || isCtrlU) {
        e.preventDefault();
        emitProctorEvent({
          type: 'DEVTOOLS_SHORTCUT',
          severity: 'orange',
          confidence: 1.0,
          metadata: {
            key: e.key,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            shiftKey: e.shiftKey
          }
        });
      }

      // Record keystroke timestamp for uniform cadence anomaly detection
      const now = Date.now();
      keystrokeTimestampsRef.current.push(now);
      if (keystrokeTimestampsRef.current.length > 25) {
        keystrokeTimestampsRef.current.shift();
      }

      // Evaluate IKIs when we have at least 15 keystrokes
      if (
        keystrokeTimestampsRef.current.length >= 15 &&
        now - lastKeystrokeEvalRef.current >= 4000
      ) {
        lastKeystrokeEvalRef.current = now;
        const stamps = keystrokeTimestampsRef.current;
        const ikis = [];
        for (let i = 1; i < stamps.length; i++) {
          ikis.push(stamps[i] - stamps[i - 1]);
        }
        const meanIki = ikis.reduce((a, b) => a + b, 0) / ikis.length;
        const variance =
          ikis.reduce((acc, iki) => acc + Math.pow(iki - meanIki, 2), 0) / ikis.length;
        const stdDevIki = Math.sqrt(variance);

        // Near-zero variation (< 12ms) indicates automated/scripted keystroke injection
        if (stdDevIki < (proctorConfigs.thresholds.typing?.uniformIkiStdDevMs || 12)) {
          emitProctorEvent({
            type: 'TYPING_ANOMALY_UNIFORM_KEYSTROKES',
            severity: 'orange',
            confidence: 0.94,
            metadata: {
              meanIkiMs: Math.round(meanIki),
              stdDevIkiMs: Math.round(stdDevIki),
              sampleCount: ikis.length
            }
          });
        }
      }
    };

    // 7. Window Resize & Multi-Monitor Suspicion
    const handleResize = () => {
      const screenWidth = window.screen?.width || 1920;
      const isMultiScreen =
        window.screen?.isExtended ||
        window.screenLeft < 0 ||
        window.screenLeft > screenWidth;

      emitProctorEvent({
        type: 'WINDOW_RESIZE_EXTRA_MONITOR',
        severity: 'orange',
        confidence: 0.88,
        metadata: {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          screenWidth,
          isMultiScreen: Boolean(isMultiScreen)
        }
      });
    };

    // 8. Device changes
    const handleDeviceChange = () => {
      emitProctorEvent({
        type: 'DEVICE_DISCONNECTED',
        severity: 'orange',
        confidence: 0.9,
        metadata: { reason: 'Media device configuration changed' }
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('cut', handleCut);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    if (navigator.mediaDevices) {
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('copy', handleCopy);
      document.removeEventListener('cut', handleCut);
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);

      if (navigator.mediaDevices) {
        navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      }
    };
  }, [isEnabled, emitProctorEvent, applyTrustDeduction, performCameraCheck]);

  // Real-Time Integrity Metrics Calculation Loop (Every 1000ms)
  useEffect(() => {
    if (!isEnabled) return;

    const interval = setInterval(() => {
      const elapsed = Math.max(1000, Date.now() - sessionStartTimeRef.current);
      const currentLoss = focusLossStartTimeRef.current ? Date.now() - focusLossStartTimeRef.current : 0;
      const totalLoss = totalFocusLossMsRef.current + currentLoss;
      const retPct = Math.max(0, Math.min(100, Math.round(((elapsed - totalLoss) / elapsed) * 100)));
      setFocusRetentionPct(retPct);

      const presentMs = totalFacePresentMsRef.current + (!faceMissingStartTimeRef.current ? 1000 : 0);
      const facePct = Math.max(0, Math.min(100, Math.round((presentMs / elapsed) * 100)));
      setFacePresencePct(facePct);

      // Check camera & mic stream availability
      const stream = videoRef?.current?.srcObject;
      const vTrack = stream?.getVideoTracks?.()[0];
      const aTrack = stream?.getAudioTracks?.()[0];
      const camOk = Boolean(vTrack && vTrack.readyState === 'live' && vTrack.enabled);
      const micOk = Boolean(aTrack && aTrack.readyState === 'live' && aTrack.enabled);
      setCameraAvailable(camOk);
      setMicAvailable(micOk);
    }, 1000);

    return () => clearInterval(interval);
  }, [isEnabled, videoRef]);

  // Handle Candidate-Side Warning events from Socket.io (proctor:warning)
  useEffect(() => {
    if (!socket) return;

    const handleProctorWarning = (warningPayload) => {
      setLatestWarning(warningPayload);
      setWarnings((prev) => [warningPayload, ...prev.slice(0, 19)]);

      if (warningPayload.counts) {
        setViolationCounts(warningPayload.counts);
      }
      if (warningPayload.integrityScore !== undefined) {
        setIntegrityScore(warningPayload.integrityScore);
      }
      if (warningPayload.integrityStatus) {
        setIntegrityStatus(warningPayload.integrityStatus);
      }

      if (onWarning) {
        onWarning(warningPayload);
      }

      // Auto dismiss yellow warnings after 6 seconds; keep orange/red longer
      if (warningPayload.severity === 'yellow') {
        setTimeout(() => {
          setLatestWarning((current) =>
            current?.timestamp === warningPayload.timestamp ? null : current
          );
        }, 6000);
      }
    };

    socket.on('proctor:warning', handleProctorWarning);

    return () => {
      socket.off('proctor:warning', handleProctorWarning);
    };
  }, [socket, onWarning]);

  // ----------------------------------------------------------------
  // Helper: Detect Implausibly Fast Answer Velocity
  // ----------------------------------------------------------------
  const checkAnswerSpeed = useCallback(
    ({ text = '', durationSeconds = 1 }) => {
      const chars = text.trim().length;
      const minChars = proctorConfigs.thresholds.typing?.fastAnswerMinChars || 100;
      const maxSecs = proctorConfigs.thresholds.typing?.fastAnswerMaxSeconds || 3;

      if (chars >= minChars && durationSeconds <= maxSecs) {
        emitProctorEvent({
          type: 'IMPLAUSIBLY_FAST_ANSWER',
          severity: 'orange',
          confidence: 0.92,
          metadata: {
            charCount: chars,
            durationSeconds,
            calculatedWpm: Math.round(((chars / 5) / Math.max(1, durationSeconds)) * 60)
          }
        });
      }
    },
    [emitProctorEvent]
  );

  // ----------------------------------------------------------------
  // Helper: Check AI-Generated Text Risk Indicator (burstiness + LLM)
  // Labelled as a risk indicator only
  // ----------------------------------------------------------------
  const checkAITextRisk = useCallback(
    async (text, questionContext = '') => {
      if (!text || text.trim().length < 80) return null;
      try {
        const res = await proctorAPI.checkTextAIRisk({ text, questionContext });
        const analysis = res.data?.data;
        if (analysis?.isRiskIndicator) {
          emitProctorEvent({
            type: 'AI_TEXT_RISK_INDICATOR',
            severity: 'orange',
            confidence: analysis.confidence || 0.85,
            metadata: {
              riskScore: analysis.riskScore,
              riskLevel: analysis.riskLevel,
              burstiness: analysis.burstiness,
              rationale: analysis.rationale,
              disclaimer: analysis.disclaimer
            }
          });
        }
        return analysis;
      } catch (err) {
        return null;
      }
    },
    [emitProctorEvent]
  );

  // ----------------------------------------------------------------
  // Rolling 10-Second MediaRecorder Buffer
  // Slices video every 1000ms and retains rolling buffer for alert-only upload
  // ----------------------------------------------------------------
  useEffect(() => {
    if (!isEnabled || typeof window === 'undefined') return;
    const stream = videoRef?.current?.srcObject;
    if (!stream || typeof MediaRecorder === 'undefined') return;

    try {
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      rollingMediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          const now = Date.now();
          rollingChunksRef.current.push({ data: e.data, timestamp: now });
          // Purge chunks older than 11 seconds to keep rolling 10-second buffer
          const cutoff = now - 11000;
          rollingChunksRef.current = rollingChunksRef.current.filter((c) => c.timestamp >= cutoff);
        }
      };

      recorder.start(1000);
    } catch (err) {
      console.warn('Rolling MediaRecorder setup notice:', err);
    }

    return () => {
      if (rollingMediaRecorderRef.current && rollingMediaRecorderRef.current.state !== 'inactive') {
        try {
          rollingMediaRecorderRef.current.stop();
        } catch (e) {}
        rollingMediaRecorderRef.current = null;
      }
    };
  }, [isEnabled, videoRef]);

  // ----------------------------------------------------------------
  // WebRTC Live Video Stream Responder (SimplePeer)
  // Connects candidate camera feed directly to recruiter on request
  // ----------------------------------------------------------------
  useEffect(() => {
    if (!socket || !isEnabled) return;

    let peer = null;

    const handleFeedRequested = ({ sessionId: reqSessionId, recruiterSocketId }) => {
      if (reqSessionId !== sessionId) return;
      const stream = videoRef?.current?.srcObject;
      if (!stream) return;

      if (peer) peer.destroy();

      peer = new SimplePeer({
        initiator: false,
        stream,
        trickle: true
      });

      peer.on('signal', (signal) => {
        socket.emit('webrtc:signal', {
          to: recruiterSocketId,
          signal,
          sessionId
        });
      });

      peer.on('error', (err) => {
        console.warn('Candidate WebRTC signal error:', err);
      });
    };

    const handleWebRTCSignal = ({ signal, sessionId: sigSessionId }) => {
      if (sigSessionId === sessionId && peer) {
        peer.signal(signal);
      }
    };

    const handleFeedStopped = ({ sessionId: stopSessionId }) => {
      if (stopSessionId === sessionId && peer) {
        peer.destroy();
        peer = null;
      }
    };

    socket.on('webrtc:feed_requested', handleFeedRequested);
    socket.on('webrtc:signal', handleWebRTCSignal);
    socket.on('webrtc:feed_stopped', handleFeedStopped);

    return () => {
      socket.off('webrtc:feed_requested', handleFeedRequested);
      socket.off('webrtc:signal', handleWebRTCSignal);
      socket.off('webrtc:feed_stopped', handleFeedStopped);
      if (peer) peer.destroy();
    };
  }, [socket, sessionId, isEnabled, videoRef]);

  // ----------------------------------------------------------------
  // Recruiter Session Control Listener (session:control)
  // Handles warning, pause, resume, and terminate actions from recruiter
  // ----------------------------------------------------------------
  useEffect(() => {
    if (!socket) return;

    const handleSessionControl = (payload) => {
      const { action, message, reason } = payload || {};
      if (action === 'warning') {
        setSessionControlState((prev) => ({
          ...prev,
          activeWarning: message || 'Proctor Warning: Please maintain focus on the exam.'
        }));
      } else if (action === 'pause') {
        setSessionControlState((prev) => ({
          ...prev,
          status: 'paused',
          reason: reason || 'Interview session has been paused by the proctor for integrity review.'
        }));
      } else if (action === 'resume') {
        setSessionControlState((prev) => ({
          ...prev,
          status: 'in_progress',
          reason: '',
          activeWarning: null
        }));
      } else if (action === 'terminate') {
        setSessionControlState((prev) => ({
          ...prev,
          status: 'terminated',
          reason: reason || 'Interview session has been terminated by the proctor.'
        }));
      }
    };

    socket.on('session:control', handleSessionControl);
    return () => {
      socket.off('session:control', handleSessionControl);
    };
  }, [socket]);

  // Dismiss currently visible warning banner
  const dismissWarning = useCallback(() => {
    setLatestWarning(null);
    setSessionControlState((prev) => ({ ...prev, activeWarning: null }));
  }, []);

  // Request fullscreen trigger
  const requestFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch (err) {
      console.warn('Fullscreen request denied:', err);
    }
  }, []);

  // Inject demo violation events carrying source: 'demo' (viva fallback)
  const injectDemoEvent = useCallback((demoType) => {
    const now = new Date().toISOString();
    let demoEvent = null;

    if (demoType === 'phone') {
      demoEvent = {
        type: 'PROHIBITED_OBJECT',
        severity: 'red',
        confidence: 0.99,
        source: 'demo',
        metadata: {
          detectedObjects: [{ class: 'cell phone', score: 0.99 }],
          source: 'demo',
          isSimulated: true
        },
        timestamp: now
      };
    } else if (demoType === 'second_face') {
      demoEvent = {
        type: 'MULTIPLE_FACES',
        severity: 'red',
        confidence: 0.98,
        source: 'demo',
        metadata: {
          faceCount: 2,
          source: 'demo',
          isSimulated: true
        },
        timestamp: now
      };
    } else if (demoType === 'identity_mismatch') {
      demoEvent = {
        type: 'IDENTITY_MISMATCH',
        severity: 'red',
        confidence: 0.96,
        source: 'demo',
        metadata: {
          distance: 0.78,
          threshold: 0.50,
          source: 'demo',
          isSimulated: true
        },
        timestamp: now
      };
    }

    if (demoEvent) {
      emitProctorEvent(demoEvent);
      applyTrustDeduction(`[SIMULATED] ${demoEvent.type}`, 15, demoEvent.type, 0, demoEvent.metadata);
      setLatestWarning({
        type: demoEvent.type,
        severity: demoEvent.severity,
        message: `[SIMULATED] Test violation injected: ${demoEvent.type}`,
        timestamp: now
      });
    }
  }, [emitProctorEvent, applyTrustDeduction]);

  const totalDeductions = trustDeductions.reduce((sum, d) => sum + (d.points || 0), 0);
  const calculatedTrustScore = Math.max(0, Math.min(100, 100 - totalDeductions));

  return {
    isRunning,
    isModelsLoading,
    modelsError,
    isLowPerformanceMode,
    isLowPowerMode,
    setLowPowerMode,
    toggleLowPowerMode,
    isDetectionPaused,
    cameraCheckStatus,
    performCameraCheck,
    proctorDebugStats,
    flushEventBatch,
    retryModels: initModels,
    injectDemoEvent,
    latestWarning,
    warnings,
    dismissWarning,
    violationCounts,
    integrityScore: calculatedTrustScore,
    trustScore: calculatedTrustScore,
    integrityStatus,
    sessionControlState,
    isFullscreen,
    requestFullscreen,
    captureSnapshot,
    checkAnswerSpeed,
    checkAITextRisk,
    liveFaceInFrame,
    liveGaze,
    liveEyeFocus,
    // Real-Time Integrity & Authentication Metrics
    tabSwitchCount,
    focusStatus,
    facePresenceStatus,
    cameraAvailable,
    micAvailable,
    facePresencePct,
    focusRetentionPct,
    trustDeductions,
    auditLog,
    isFaceMissingLong,
    realtimeMetrics: {
      facePresencePct,
      focusRetentionPct,
      tabSwitchCount,
      cameraAvailable,
      micAvailable,
      focusStatus,
      facePresenceStatus,
      trustScore: calculatedTrustScore,
      trustDeductions
    }
  };
}

export default useProctor;
