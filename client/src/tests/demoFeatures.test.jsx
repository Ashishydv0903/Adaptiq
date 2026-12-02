import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ScoreComputationDrawer } from '../components/feedback/ScoreComputationDrawer';
import { IntegrityTimelineSection } from '../components/proctoring/IntegrityTimelineSection';
import { AboutSciencePage } from '../pages/AboutSciencePage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Alan Turing', email: 'candidate@adaptiq.ai', role: 'candidate' },
    login: vi.fn().mockResolvedValue({ role: 'candidate' })
  })
}));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    publicAPI: {
      getDemoStatus: vi.fn().mockResolvedValue({
        data: {
          success: true,
          data: {
            enabled: true,
            demoSessionId: 'demo-session-123',
            flaggedSessionId: 'flagged-session-456',
            biasedQuestionTitle: 'Idiomatic Colloquial Monologue',
            rootCauseSkillSlug: 'networking-dns-tcp-http',
            accounts: []
          }
        }
      }),
      resetDemo: vi.fn().mockResolvedValue({
        data: {
          success: true,
          data: { demoSessionId: 'demo-session-123' }
        }
      })
    }
  };
});

import { DemoModeBar } from '../components/common/DemoModeBar';
import { publicAPI } from '../services/api';

beforeEach(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.clearAllMocks();
});

describe('Demo Mode, Score Computation Drawer, Integrity Timeline & About Science', () => {
  it('ScoreComputationDrawer renders 5 rubric dims, 3 passes, quotes, 7 SHAP entries, and live what-if slider', () => {
    render(
      <ScoreComputationDrawer
        isOpen={true}
        onClose={vi.fn()}
        fallbackScore={84}
      />
    );

    expect(screen.getByTestId('score-computation-drawer')).toBeTruthy();
    expect(screen.getByText(/Five Rubric Dimensions/i)).toBeTruthy();
    expect(screen.getByText(/Pass #1/i)).toBeTruthy();
    expect(screen.getByText(/Pass #2/i)).toBeTruthy();
    expect(screen.getByText(/Pass #3/i)).toBeTruthy();
    expect(screen.getByText(/Verbatim Evidence Quotes/i)).toBeTruthy();

    // All 7 SHAP contributions rendered
    [
      'correctness',
      'depth',
      'clarity',
      'completeness',
      'relevance',
      'conceptCoverage',
      'semanticSimilarity'
    ].forEach((feat) => {
      expect(screen.getByTestId(`shap-contrib-${feat}`)).toBeTruthy();
    });

    const initialScore = Number(screen.getByTestId('what-if-projected-score').textContent);
    const slider = screen.getByLabelText(/What-if slider for Correctness/i);
    fireEvent.change(slider, { target: { value: '10' } });
    const updatedScore = Number(screen.getByTestId('what-if-projected-score').textContent);
    expect(updatedScore).toBeGreaterThan(initialScore);
  });

  it('IntegrityTimelineSection renders decayed timeline and keeps evidence snapshots blurred until clicked', () => {
    const timeline = {
      startingScore: 100,
      thresholdScore: 75,
      finalScore: 86,
      decayedCurve: [
        { label: '0:00', score: 100, eventType: 'Session Started', deduction: 0 },
        { label: '4:00', score: 95, eventType: 'tab_switch', deduction: 5 },
        { label: '9:00', score: 86, eventType: 'looking_away', deduction: 9 }
      ],
      events: [
        { id: 'e1', timeLabel: '4:00', eventType: 'tab_switch', severity: 'WARNING', deduction: 5, resultingScore: 95, message: 'Switched tab briefly.' },
        { id: 'e2', timeLabel: '9:00', eventType: 'looking_away', severity: 'HIGH', deduction: 9, resultingScore: 86, message: 'Off-axis gaze > 25 deg.' }
      ],
      evidenceSnapshots: [
        {
          id: 'snap-1',
          label: 'Gaze Excursion Capture',
          eventType: 'looking_away',
          severity: 'orange',
          snapshotDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='
        }
      ]
    };

    render(<IntegrityTimelineSection integrityTimeline={timeline} />);

    expect(screen.getByTestId('integrity-timeline-section')).toBeTruthy();
    expect(screen.getByText(/Final Integrity: 86 \/ 100/i)).toBeTruthy();
    expect(screen.getByTestId('timeline-event-0')).toBeTruthy();
    expect(screen.getByTestId('timeline-event-1')).toBeTruthy();

    // Initially blurred
    expect(screen.getByTestId('evidence-snapshot-blur-overlay-0')).toBeTruthy();
    expect(screen.getByTestId('evidence-snapshot-img-0').className).toContain('blur-md');

    // Click to reveal
    fireEvent.click(screen.getByTestId('evidence-snapshot-toggle-0'));
    expect(screen.queryByTestId('evidence-snapshot-blur-overlay-0')).toBeNull();
    expect(screen.getByTestId('evidence-snapshot-img-0').className).toContain('blur-none');

    // Click again to blur back
    fireEvent.click(screen.getByTestId('evidence-snapshot-toggle-0'));
    expect(screen.getByTestId('evidence-snapshot-blur-overlay-0')).toBeTruthy();
  });

  it('AboutSciencePage renders 4 KaTeX formula cards and live ability slider updates CAT item selection', () => {
    render(
      <MemoryRouter>
        <AboutSciencePage />
      </MemoryRouter>
    );

    ['3pl', 'fisher', 'eap', 'bkt'].forEach((id) => {
      const card = screen.getByTestId(`formula-card-${id}`);
      expect(card.querySelector('.katex')).toBeTruthy();
    });

    const slider = screen.getByTestId('science-theta-slider');
    fireEvent.change(slider, { target: { value: '-1.5' } });
    expect(screen.getByTestId('science-theta-value').textContent).toContain('-1.5');
    expect(screen.getByTestId('cat-best-item').textContent).toContain('Easy');

    fireEvent.change(slider, { target: { value: '1.5' } });
    expect(screen.getByTestId('science-theta-value').textContent).toContain('+1.5');
    expect(screen.getByTestId('cat-best-item').textContent).toContain('Hard');
  });

  it('DemoModeBar executes single-button Reset Demo via publicAPI', async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <DemoModeBar />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const resetBtn = screen.getByTestId('demo-reset-btn');
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect(publicAPI.resetDemo).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId('demo-reset-toast')).toBeTruthy();
  });
});
