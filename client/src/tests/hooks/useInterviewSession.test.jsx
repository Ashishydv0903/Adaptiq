import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useInterviewSession from '../../hooks/useInterviewSession';
import { api, sessionAPI } from '../../services/api';

const socketHandlers = {};
const mockSocket = {
  on: vi.fn((event, cb) => {
    socketHandlers[event] = cb;
  }),
  emit: vi.fn(),
  disconnect: vi.fn()
};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocket)
}));

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn()
  },
  sessionAPI: {
    exitSession: vi.fn()
  }
}));

describe('useInterviewSession Hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(socketHandlers).forEach((k) => delete socketHandlers[k]);
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    api.get.mockResolvedValue({
      data: {
        data: {
          session: {
            _id: 'sess-1',
            track: 'fullstack',
            status: 'in_progress',
            abilityTheta: 0.25,
            abilitySem: 0.72,
            percentileScore: 60
          },
          timer: { remainingSeconds: 120 },
          currentQuestion: {
            _id: 'q-1',
            title: 'Explain REST vs GraphQL',
            roundType: 'technical'
          }
        }
      }
    });
    api.post.mockResolvedValue({ data: { data: {} } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('loads initial session state, wires socket events, and tracks integrity warnings', async () => {
    const { result } = renderHook(() => useInterviewSession({ sessionId: 'sess-1' }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.session._id).toBe('sess-1');
    expect(result.current.currentQuestion._id).toBe('q-1');
    expect(result.current.remainingTimerSeconds).toBe(120);
    expect(result.current.abilityData.theta).toBe(0.25);

    act(() => {
      socketHandlers.connect?.();
      socketHandlers['session:ability_updated']?.({
        theta: 0.9,
        sem: 0.4,
        percentileScore: 81
      });
    });

    expect(mockSocket.emit).toHaveBeenCalledWith('join_session', 'sess-1');
    expect(result.current.abilityData.theta).toBe(0.9);
    expect(result.current.abilityData.percentile).toBe(81);

    act(() => {
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new Event('fullscreenchange'));
      const pasteEvt = new Event('paste');
      Object.defineProperty(pasteEvt, 'clipboardData', {
        value: { getData: () => 'x'.repeat(80) }
      });
      window.dispatchEvent(pasteEvt);
    });

    expect(result.current.integrityWarnings).toBe(1);
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'client_integrity_event',
      expect.objectContaining({ eventType: 'tab_switch' })
    );
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'client_integrity_event',
      expect.objectContaining({ eventType: 'paste' })
    );

    act(() => {
      socketHandlers['session:completed']?.({
        finalTheta: 1.1,
        finalSEM: 0.28,
        finalPercentile: 86
      });
    });
    expect(result.current.session.status).toBe('completed');
  });

  test('handles pause, resume, hint unlock, STAR check, and answer submission lifecycle', async () => {
    const proctorHooks = {
      checkAnswerSpeed: vi.fn(),
      checkAITextRisk: vi.fn()
    };

    const { result } = renderHook(() =>
      useInterviewSession({ sessionId: 'sess-1', proctorHooks, isProctorLocked: false })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    // Pause
    api.post.mockResolvedValueOnce({ data: { data: { remainingSeconds: 95 } } });
    await act(async () => {
      await result.current.handlePauseSession();
    });
    expect(result.current.isPaused).toBe(true);
    expect(result.current.remainingTimerSeconds).toBe(95);

    // Resume
    api.post.mockResolvedValueOnce({
      data: {
        data: {
          session: { _id: 'sess-1', status: 'in_progress', timer: { remainingSeconds: 95 } },
          currentQuestion: { _id: 'q-1', roundType: 'technical' }
        }
      }
    });
    await act(async () => {
      await result.current.handleResumeSession();
    });
    expect(result.current.isPaused).toBe(false);

    // Unlock hint
    api.post.mockResolvedValueOnce({
      data: { data: { unlockedHint: { level: 1, hintText: 'Consider caching headers.' } } }
    });
    await act(async () => {
      await result.current.handleUnlockHint(1);
    });
    expect(result.current.unlockedHints).toHaveLength(1);

    // STAR eval + AI analyze
    act(() => {
      result.current.setAnswer('Situation: High latency. Action: Added Redis cache. Result: p95 dropped 40%.');
    });

    api.post.mockResolvedValueOnce({ data: { data: { evaluation: { starScore: 88 } } } });
    await act(async () => {
      await result.current.handleEvaluateStar();
    });
    expect(result.current.starFeedback.starScore).toBe(88);

    api.post.mockResolvedValueOnce({ data: { data: { evaluation: { overallScore: 84 } } } });
    await act(async () => {
      await result.current.handleAnalyzeWithAI();
    });
    expect(result.current.feedbackModalOpen).toBe(true);
    expect(result.current.activeEvaluation.overallScore).toBe(84);

    // Submit answer advancing to next question (voice round activates voice mode)
    api.post.mockResolvedValueOnce({
      data: {
        data: {
          theta: 0.75,
          isCompleted: false,
          nextQuestion: { _id: 'q-2', roundType: 'voice', title: 'Describe a production outage' },
          timer: { remainingSeconds: 180 },
          feedback: { wasCorrect: true, score: 85, starEvaluation: { starScore: 90 } },
          rounds: [{ roundType: 'technical', status: 'completed' }],
          currentRound: 'voice',
          currentRoundIndex: 1
        }
      }
    });

    await act(async () => {
      await result.current.handleSubmitAnswer();
    });

    expect(proctorHooks.checkAnswerSpeed).toHaveBeenCalled();
    expect(proctorHooks.checkAITextRisk).toHaveBeenCalled();
    expect(result.current.currentQuestion._id).toBe('q-2');
    expect(result.current.useVoiceMode).toBe(true);
    expect(result.current.lastFeedback.newTheta).toBe(0.75);
  });

  test('handles proctor lock, 503 code execution unavailable, finish, and graceful exit', async () => {
    const { result, rerender } = renderHook(
      ({ locked }) => useInterviewSession({ sessionId: 'sess-1', isProctorLocked: locked }),
      { initialProps: { locked: true } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.handleSubmitAnswer('test');
    });
    expect(result.current.error).toMatch(/Submission blocked/i);

    await act(async () => {
      await result.current.handleEvaluateStar();
    });
    expect(result.current.error).toMatch(/proctoring lock is active/i);

    rerender({ locked: false });
    api.post.mockRejectedValueOnce({
      response: { status: 503, data: { code: 'EXECUTION_UNAVAILABLE' } }
    });
    await act(async () => {
      await result.current.handleSubmitAnswer('console.log(1)');
    });
    expect(result.current.error).toMatch(/Code execution is unavailable/i);

    // Finish assessment + view completion feedback
    api.post.mockResolvedValueOnce({
      data: { data: { session: { abilityTheta: 0.8, percentileScore: 79 } } }
    });
    await act(async () => {
      await result.current.handleFinishAssessment();
    });
    expect(result.current.session.status).toBe('completed');

    api.get.mockResolvedValueOnce({
      data: { data: { evaluations: [{ _id: 'eval-1', overallScore: 82 }] } }
    });
    await act(async () => {
      await result.current.handleViewCompletionFeedback();
    });
    expect(result.current.activeEvaluation._id).toBe('eval-1');

    // Graceful exit
    sessionAPI.exitSession.mockResolvedValueOnce({
      data: { data: { session: { _id: 'sess-1', status: 'completed' } } }
    });
    await act(async () => {
      await result.current.handleConfirmExitInterview({ auditLog: [] });
    });
    expect(result.current.showExitModal).toBe(false);
    expect(result.current.isExiting).toBe(false);
  });
});
