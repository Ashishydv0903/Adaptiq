import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PreInterviewSystemCheck from '../pages/PreInterviewSystemCheck.jsx';
import InterviewQuestionCard from '../components/interview/InterviewQuestionCard.jsx';
import * as faceLandmarker from '../services/vision/faceLandmarker.js';
import * as objectDetector from '../services/vision/objectDetector.js';
import * as faceIdentity from '../services/vision/faceIdentity.js';
import { proctorAPI } from '../services/api.js';
import { useSafeQuery, queryClient } from '../lib/queryClient.js';

vi.mock('../services/api.js', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn()
  },
  proctorAPI: {
    getConsent: vi.fn(),
    saveConsent: vi.fn(),
    enrolBiometrics: vi.fn(),
    uploadEvidence: vi.fn(),
    getActiveSessions: vi.fn()
  }
}));

vi.mock('../services/vision/faceLandmarker.js', () => ({
  initFaceLandmarker: vi.fn().mockResolvedValue({}),
  detectFaceLandmarks: vi.fn()
}));

vi.mock('../services/vision/objectDetector.js', () => ({
  initObjectDetector: vi.fn().mockResolvedValue({})
}));

vi.mock('../services/vision/faceIdentity.js', () => ({
  initFaceIdentity: vi.fn().mockResolvedValue(true),
  enrol: vi.fn()
}));

vi.mock('../components/interview/MonacoCodeEditor', () => ({
  MonacoCodeEditor: () => <div data-testid="lazy-monaco-editor">Monaco Editor Loaded</div>,
  default: () => <div data-testid="lazy-monaco-editor">Monaco Editor Loaded</div>
}));

describe('Frontend First-Load & Lazy Performance Optimizations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
  });

  it('defers loading MediaPipe/COCO-SSD/face-api until candidate grants consent', async () => {
    proctorAPI.getConsent.mockResolvedValue({ data: { data: { hasConsented: false } } });
    proctorAPI.saveConsent.mockResolvedValue({ data: { success: true } });

    render(
      <MemoryRouter initialEntries={['/system-check/sess_consent_gate']}>
        <Routes>
          <Route path="/system-check/:sessionId" element={<PreInterviewSystemCheck />} />
        </Routes>
      </MemoryRouter>
    );

    // Before consent is granted, NO vision models should have loaded
    await new Promise((r) => setTimeout(r, 40));
    expect(faceLandmarker.initFaceLandmarker).not.toHaveBeenCalled();
    expect(objectDetector.initObjectDetector).not.toHaveBeenCalled();
    expect(faceIdentity.initFaceIdentity).not.toHaveBeenCalled();

    // Grant consent
    const consentBtn = await screen.findByRole('button', { name: /I Agree & Give Consent/i });
    fireEvent.click(consentBtn);

    await waitFor(() => {
      expect(faceLandmarker.initFaceLandmarker).toHaveBeenCalledTimes(1);
      expect(objectDetector.initObjectDetector).toHaveBeenCalledTimes(1);
      expect(faceIdentity.initFaceIdentity).toHaveBeenCalledTimes(1);
    });
  });

  it('loads MonacoCodeEditor lazily only when rendering coding round questions', async () => {
    const mcqQuestion = {
      _id: 'q_mcq_1',
      title: 'HTTP Status Codes',
      prompt: 'Which status indicates rate limit exceeded?',
      roundType: 'mcq',
      difficultyLevel: 'easy',
      options: ['401', '403', '429', '503']
    };

    const { rerender } = render(
      <InterviewQuestionCard
        currentQuestion={mcqQuestion}
        session={{ rounds: [{ roundType: 'mcq' }] }}
        answer=""
        setAnswer={vi.fn()}
        setCodingLanguage={vi.fn()}
        useVoiceMode={false}
        setUseVoiceMode={vi.fn()}
        submitting={false}
        sessionId="sess_1"
        handleSubmitAnswer={vi.fn()}
      />
    );

    expect(screen.queryByTestId('lazy-monaco-editor')).not.toBeInTheDocument();

    const codingQuestion = {
      _id: 'q_code_1',
      title: 'Two Sum',
      prompt: 'Return indices adding up to target',
      roundType: 'coding',
      difficultyLevel: 'medium'
    };

    rerender(
      <InterviewQuestionCard
        currentQuestion={codingQuestion}
        session={{ rounds: [{ roundType: 'coding' }] }}
        answer=""
        setAnswer={vi.fn()}
        setCodingLanguage={vi.fn()}
        useVoiceMode={false}
        setUseVoiceMode={vi.fn()}
        submitting={false}
        sessionId="sess_1"
        handleSubmitAnswer={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('lazy-monaco-editor')).toBeInTheDocument();
    });
  });

  it('deduplicates concurrent requests and caches responses via TanStack Query', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ count: 42 });

    function TestWidget({ id }) {
      const { data } = useSafeQuery({
        queryKey: ['dedup', 'test'],
        queryFn: fetchSpy,
        staleTime: 60000
      });
      return <div data-testid={`widget-${id}`}>{data ? data.count : 'loading'}</div>;
    }

    render(
      <>
        <TestWidget id="a" />
        <TestWidget id="b" />
      </>
    );

    await waitFor(() => {
      expect(screen.getByTestId('widget-a').textContent).toBe('42');
      expect(screen.getByTestId('widget-b').textContent).toBe('42');
    });

    // Request deduplication guarantees backend fetch executes only ONCE across concurrent mounts
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
