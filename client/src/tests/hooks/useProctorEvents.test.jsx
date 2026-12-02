import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useProctor from '../../hooks/useProctor';
import { api, sessionAPI, proctorAPI } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    post: vi.fn().mockResolvedValue({ data: { data: {} } })
  },
  sessionAPI: {
    recordAuditEvent: vi.fn().mockResolvedValue({ data: { data: {} } })
  },
  proctorAPI: {
    checkTextAIRisk: vi.fn().mockResolvedValue({
      data: {
        data: {
          isRiskIndicator: true,
          confidence: 0.9,
          riskScore: 85,
          riskLevel: 'HIGH',
          burstiness: 0.2,
          rationale: 'Uniform cadence',
          disclaimer: 'Advisory'
        }
      }
    }),
    uploadEvidence: vi.fn().mockResolvedValue({ data: { data: {} } })
  }
}));

describe('useProctor Controls, Socket & Browser Event Hooks', () => {
  let socketHandlers;
  let mockSocket;
  let workerInstances;
  const originalWorker = globalThis.Worker;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    api.post.mockResolvedValue({ data: { data: {} } });
    sessionAPI.recordAuditEvent.mockResolvedValue({ data: { data: {} } });
    proctorAPI.checkTextAIRisk.mockResolvedValue({
      data: {
        data: {
          isRiskIndicator: true,
          confidence: 0.9,
          riskScore: 85,
          riskLevel: 'HIGH',
          burstiness: 0.2,
          rationale: 'Uniform cadence',
          disclaimer: 'Advisory'
        }
      }
    });
    proctorAPI.uploadEvidence.mockResolvedValue({ data: { data: {} } });
    socketHandlers = {};
    mockSocket = {
      connected: true,
      emit: vi.fn(),
      on: vi.fn((event, handler) => {
        socketHandlers[event] = handler;
      }),
      off: vi.fn()
    };

    workerInstances = [];
    globalThis.Worker = class MockWorker {
      constructor() {
        this.onmessage = null;
        this.onerror = null;
        this.postMessage = vi.fn();
        this.terminate = vi.fn();
        workerInstances.push(this);
      }
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.Worker = originalWorker;
  });

  const makeVideoRef = () => ({
    current: {
      readyState: 4,
      videoWidth: 640,
      videoHeight: 480,
      srcObject: {
        getVideoTracks: () => [{ readyState: 'live', enabled: true, muted: false }],
        getAudioTracks: () => [{ readyState: 'live', enabled: true }]
      }
    }
  });

  test('handles browser integrity listeners (blur/focus, copy/cut/paste, contextmenu, devtools key, resize)', () => {
    const videoRef = makeVideoRef();
    const { result } = renderHook(() =>
      useProctor({
        videoRef,
        socket: mockSocket,
        sessionId: 'sess-proctor-1',
        isEnabled: true,
        hasCameraConsent: true
      })
    );

    act(() => {
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(1500);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('fullscreenchange'));
      document.dispatchEvent(new Event('copy'));
      document.dispatchEvent(new Event('cut'));

      const shortPaste = new Event('paste');
      Object.defineProperty(shortPaste, 'clipboardData', {
        value: { getData: () => 'short' }
      });
      document.dispatchEvent(shortPaste);

      const largePaste = new Event('paste');
      Object.defineProperty(largePaste, 'clipboardData', {
        value: { getData: () => 'A'.repeat(120) }
      });
      document.dispatchEvent(largePaste);

      document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F12', keyCode: 123, cancelable: true }));
      window.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(2000);
    });

    expect(result.current.tabSwitchCount).toBeGreaterThanOrEqual(1);
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'proctor:events_batch',
      expect.objectContaining({ sessionId: 'sess-proctor-1' })
    );
  });

  test('handles recruiter session:control, proctor:warning, demo injection, low-power toggle, and fullscreen', async () => {
    const onWarning = vi.fn();
    document.documentElement.requestFullscreen = vi.fn().mockResolvedValue();

    const { result } = renderHook(() =>
      useProctor({
        videoRef: makeVideoRef(),
        socket: mockSocket,
        sessionId: 'sess-proctor-2',
        isEnabled: true,
        hasCameraConsent: true,
        onWarning
      })
    );

    act(() => {
      socketHandlers['session:control']?.({ action: 'warning', message: 'Look at screen' });
    });
    expect(result.current.sessionControlState.activeWarning).toBe('Look at screen');

    act(() => {
      socketHandlers['session:control']?.({ action: 'pause', reason: 'Manual review' });
    });
    expect(result.current.sessionControlState.status).toBe('paused');

    act(() => {
      socketHandlers['session:control']?.({ action: 'resume' });
    });
    expect(result.current.sessionControlState.status).toBe('in_progress');

    act(() => {
      socketHandlers['session:control']?.({ action: 'terminate', reason: 'Violation' });
    });
    expect(result.current.sessionControlState.status).toBe('terminated');

    act(() => {
      socketHandlers['proctor:warning']?.({
        type: 'GAZE_AWAY',
        severity: 'yellow',
        counts: { yellow: 1, orange: 0, red: 0 },
        integrityScore: 98,
        integrityStatus: 'YELLOW',
        timestamp: '2026-12-01T00:00:00Z'
      });
    });
    expect(onWarning).toHaveBeenCalled();

    act(() => {
      result.current.dismissWarning();
      result.current.toggleLowPowerMode();
      result.current.injectDemoEvent('phone');
      result.current.injectDemoEvent('second_face');
      result.current.injectDemoEvent('identity_mismatch');
    });

    expect(result.current.isLowPowerMode).toBe(true);
    expect(result.current.trustDeductions.length).toBeGreaterThanOrEqual(3);

    await act(async () => {
      await result.current.requestFullscreen();
    });
    expect(document.documentElement.requestFullscreen).toHaveBeenCalled();

    await act(async () => {
      result.current.checkAnswerSpeed({ text: 'A'.repeat(250), durationSeconds: 2 });
      await result.current.checkAITextRisk(
        'My own detailed architectural explanation of JavaScript event loops, microtasks, macrotasks, and rendering frames in the browser.',
        'Explain event loop'
      );
    });
    expect(proctorAPI.checkTextAIRisk).toHaveBeenCalled();
  });
});
