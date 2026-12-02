import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';
import {
  AdaptiveRateController,
  computeCappedDimensions,
  AUTO_THROTTLE_THRESHOLD_MS,
  MAX_INFERENCE_DIMENSION
} from '../../workers/proctorWorkerEngine.js';
import {
  useProctor,
  compressVideoSnapshot,
  SNAPSHOT_MAX_DIM,
  SNAPSHOT_JPEG_QUALITY,
  EVENT_BATCH_INTERVAL_MS
} from '../../hooks/useProctor.js';
import { LiveProctoringMonitor } from '../../components/interview/LiveProctoringMonitor.jsx';

describe('Off-Main-Thread Worker Proctoring Pipeline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('1. Adaptive Frame Rate Controller (5 fps / 1 fps & >120ms Auto-Throttle)', () => {
    it('runs face landmarks at 5 fps (200ms) and object detection at 1 fps (1000ms) by default', () => {
      const ctrl = new AdaptiveRateController();
      const cfg = ctrl.getActiveConfig();

      expect(cfg.landmarkFps).toBe(5);
      expect(cfg.landmarkIntervalMs).toBe(200);
      expect(cfg.objectFps).toBe(1);
      expect(cfg.objectIntervalMs).toBe(1000);

      // t=1000ms: both trigger on initial frame
      expect(ctrl.shouldRunLandmarks(1000)).toBe(true);
      expect(ctrl.shouldRunObjects(1000)).toBe(true);

      // t=1150ms (150ms later): neither triggers
      expect(ctrl.shouldRunLandmarks(1150)).toBe(false);
      expect(ctrl.shouldRunObjects(1150)).toBe(false);

      // t=1200ms (200ms later = 5fps): landmarks trigger, objects wait
      expect(ctrl.shouldRunLandmarks(1200)).toBe(true);
      expect(ctrl.shouldRunObjects(1200)).toBe(false);

      // t=2000ms (1000ms later = 1fps): objects trigger
      expect(ctrl.shouldRunObjects(2000)).toBe(true);
    });

    it('auto-throttles down when per-frame processing exceeds 120 ms', () => {
      const ctrl = new AdaptiveRateController();
      expect(AUTO_THROTTLE_THRESHOLD_MS).toBe(120);
      expect(ctrl.getMetrics().throttleLevel).toBe(0);

      // Frame exceeds 120 ms -> throttles down to Tier 1 (2.5 fps / 0.5 fps)
      const afterSlow1 = ctrl.recordFrameCost(145);
      expect(afterSlow1.isThrottled).toBe(true);
      expect(afterSlow1.throttleLevel).toBe(1);
      expect(afterSlow1.landmarkFps).toBe(2.5);
      expect(afterSlow1.objectFps).toBe(0.5);

      // Sustained slow frame -> throttles further to Tier 2 (1 fps / 0.2 fps)
      const afterSlow2 = ctrl.recordFrameCost(160);
      expect(afterSlow2.throttleLevel).toBe(2);
      expect(afterSlow2.landmarkFps).toBe(1);
      expect(afterSlow2.objectFps).toBe(0.2);
    });

    it('supports manual Low-Power Mode toggle overriding cadence cleanly', () => {
      const ctrl = new AdaptiveRateController();
      ctrl.setLowPowerMode(true);
      const lowMetrics = ctrl.getMetrics();
      expect(lowMetrics.isLowPowerMode).toBe(true);
      expect(lowMetrics.landmarkFps).toBe(1);
      expect(lowMetrics.objectFps).toBe(0);

      ctrl.setLowPowerMode(false);
      const normalMetrics = ctrl.getMetrics();
      expect(normalMetrics.isLowPowerMode).toBe(false);
      expect(normalMetrics.landmarkFps).toBe(5);
      expect(normalMetrics.objectFps).toBe(1);
    });
  });

  describe('2. Snapshot Compression (JPEG 0.6) & Resolution Cap (480 px)', () => {
    it('caps resolutions above 480 px while preserving aspect ratio', () => {
      expect(MAX_INFERENCE_DIMENSION).toBe(480);
      expect(SNAPSHOT_MAX_DIM).toBe(480);
      expect(SNAPSHOT_JPEG_QUALITY).toBe(0.6);

      const hd = computeCappedDimensions(1280, 720, 480);
      expect(hd.width).toBe(480);
      expect(hd.height).toBe(270);

      const portrait = computeCappedDimensions(640, 960, 480);
      expect(portrait.height).toBe(480);
      expect(portrait.width).toBe(320);

      const small = computeCappedDimensions(320, 240, 480);
      expect(small).toEqual({ width: 320, height: 240 });
    });

    it('compressVideoSnapshot encodes JPEG at quality 0.6 and resizes canvas <= 480px', () => {
      const drawImageMock = vi.fn();
      const toDataURLMock = vi.fn().mockReturnValue('data:image/jpeg;base64,abc123');
      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: drawImageMock }),
        toDataURL: toDataURLMock
      };
      const mockVideo = {
        readyState: 4,
        videoWidth: 1920,
        videoHeight: 1080
      };

      const dataUrl = compressVideoSnapshot(mockVideo, mockCanvas);
      expect(mockCanvas.width).toBe(480);
      expect(mockCanvas.height).toBe(270);
      expect(drawImageMock).toHaveBeenCalledWith(mockVideo, 0, 0, 480, 270);
      expect(toDataURLMock).toHaveBeenCalledWith('image/jpeg', 0.6);
      expect(dataUrl).toBe('data:image/jpeg;base64,abc123');
    });
  });

  describe('3. Event Batching (2s), Red Immediate Flush & Tab Hidden Pause/Camera-Check Return', () => {
    let originalWorker;
    let workerInstances = [];

    beforeEach(() => {
      workerInstances = [];
      originalWorker = globalThis.Worker;
      globalThis.Worker = class MockWorker {
        constructor() {
          this.postMessage = vi.fn();
          this.terminate = vi.fn();
          workerInstances.push(this);
        }
      };
    });

    afterEach(() => {
      globalThis.Worker = originalWorker;
    });

    it('batches non-red events every 2 seconds and emits RED events immediately', () => {
      vi.useFakeTimers();
      expect(EVENT_BATCH_INTERVAL_MS).toBe(2000);

      const mockSocket = {
        connected: true,
        emit: vi.fn(),
        on: vi.fn(),
        off: vi.fn()
      };
      const videoRef = { current: { readyState: 1, srcObject: null } };

      const { result } = renderHook(() =>
        useProctor({
          videoRef,
          sessionId: 'sess_batch_test',
          isEnabled: true,
          hasCameraConsent: true,
          socket: mockSocket
        })
      );

      // Emit a RED demo event -> MUST send immediately via proctor:event without waiting 2s
      act(() => {
        result.current.injectDemoEvent('phone');
      });
      expect(mockSocket.emit).toHaveBeenCalledWith(
        'proctor:event',
        expect.objectContaining({ type: 'PROHIBITED_OBJECT', severity: 'red' })
      );

      mockSocket.emit.mockClear();

      // Simulate yellow/orange event coming from worker via PROCTOR_EVALUATION
      const worker = workerInstances[0];
      act(() => {
        worker.onmessage({
          data: {
            type: 'PROCTOR_EVALUATION',
            detectedEvents: [{ type: 'LOOKING_AWAY', severity: 'yellow', confidence: 0.9 }]
          }
        });
      });

      // Before 2 seconds, NOT flushed yet!
      expect(mockSocket.emit).not.toHaveBeenCalled();

      // Advance 2000 ms -> flushed as proctor:events_batch!
      act(() => {
        vi.advanceTimersByTime(2000);
      });

      expect(mockSocket.emit).toHaveBeenCalledWith(
        'proctor:events_batch',
        expect.objectContaining({
          sessionId: 'sess_batch_test',
          events: expect.arrayContaining([
            expect.objectContaining({ type: 'LOOKING_AWAY', severity: 'yellow' })
          ])
        })
      );
    });

    it('pauses detection when tab hides and resumes with camera check on return', () => {
      const videoTrack = { readyState: 'live', enabled: true, muted: false };
      const mockStream = {
        getVideoTracks: () => [videoTrack],
        getAudioTracks: () => []
      };
      const videoRef = {
        current: {
          readyState: 4,
          videoWidth: 640,
          videoHeight: 480,
          srcObject: mockStream
        }
      };

      const { result } = renderHook(() =>
        useProctor({
          videoRef,
          sessionId: 'sess_visibility_test',
          isEnabled: true,
          hasCameraConsent: true
        })
      );

      const worker = workerInstances[0];
      expect(result.current.isDetectionPaused).toBe(false);

      // Hide tab
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(result.current.isDetectionPaused).toBe(true);
      expect(worker.postMessage).toHaveBeenCalledWith({ type: 'PAUSE_DETECTION' });

      // Return to tab -> triggers camera check & resumes detection
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(result.current.isDetectionPaused).toBe(false);
      expect(result.current.cameraCheckStatus).toBe('passed');
      expect(worker.postMessage).toHaveBeenCalledWith({ type: 'RESUME_DETECTION' });
    });
  });

  describe('4. UI Controls: Low-Power Mode Toggle & Measured Per-Frame Cost Debug Panel', () => {
    it('renders low-power toggle and expands proctor debug panel with per-frame cost', () => {
      const onToggleLowPower = vi.fn();

      render(
        <LiveProctoringMonitor
          sessionId="sess_ui_debug"
          isLowPowerMode={false}
          onToggleLowPowerMode={onToggleLowPower}
          cameraCheckStatus="passed"
          proctorDebugStats={{
            frameCostMs: 14.3,
            avgFrameCostMs: 12.1,
            p95FrameCostMs: 18.4,
            mainThreadTaskMs: 1.25,
            mainThreadUnder50msPct: 100,
            landmarkFps: 5,
            objectFps: 1,
            throttleLevel: 0,
            isThrottled: false,
            batchedEventsPending: 2,
            inferenceLocation: 'web-worker-offscreen'
          }}
        />
      );

      // Camera check badge visible on return
      expect(screen.getByTestId('proctor-camera-check-banner')).toHaveTextContent(
        /Camera check verified on return/i
      );

      // Click Low-Power toggle
      const lowPowerBtn = screen.getByTestId('low-power-toggle');
      fireEvent.click(lowPowerBtn);
      expect(onToggleLowPower).toHaveBeenCalledTimes(1);

      // Open Debug Panel
      const debugToggle = screen.getByTestId('proctor-debug-toggle');
      expect(debugToggle).toHaveTextContent('14.3ms');
      fireEvent.click(debugToggle);

      const panel = screen.getByTestId('proctor-debug-panel');
      expect(panel).toHaveTextContent(/14\.3 ms/);
      expect(panel).toHaveTextContent(/1\.25 ms/);
      expect(panel).toHaveTextContent(/100% <50ms/);
      expect(panel).toHaveTextContent(/5fps \/ 1fps/);
      expect(panel).toHaveTextContent(/2 pending/);
    });
  });
});
