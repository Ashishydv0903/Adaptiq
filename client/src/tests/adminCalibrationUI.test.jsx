import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdminDashboard from '../pages/AdminDashboard';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin_1', email: 'admin@adaptiq.ai', role: 'admin', name: 'Ada Lovelace' }
  })
}));

vi.mock('../services/api', () => {
  const mockApi = {
    get: vi.fn(),
    post: vi.fn()
  };
  return { api: mockApi, default: mockApi };
});

describe('AdminDashboard IRT Calibration & Per-Item Status UI', () => {
  const mockCalibrationPayload = {
    summary: {
      totalActive: 3,
      empiricallyCalibrated: 1,
      pendingReview: 1,
      expertEstimates: 1,
      completedResponders: 245,
      minRespondersRequired: 200,
      minItemResponsesRequired: 30
    },
    items: [
      {
        id: 'q_cal_1',
        title: 'Event Loop Microtasks Queue',
        track: 'frontend',
        roundType: 'mcq',
        currentA: 1.52,
        currentB: -0.42,
        currentC: 0.25,
        calibrationStatus: 'empirically_calibrated',
        calibratedResponseCount: 185,
        seA: 0.142,
        seB: 0.089,
        infit: 0.98,
        outfit: 0.94,
        sX2: 7.42,
        proposedParams: null
      },
      {
        id: 'q_cal_2',
        title: 'PostgreSQL Isolation Levels',
        track: 'backend',
        roundType: 'technical',
        currentA: 1.2,
        currentB: 0.3,
        currentC: 0.0,
        calibrationStatus: 'pending_review',
        calibratedResponseCount: 0,
        seA: null,
        seB: null,
        infit: null,
        outfit: null,
        sX2: null,
        proposedParams: {
          a: 1.64,
          b: -0.18,
          c: 0.0,
          seA: 0.165,
          seB: 0.095,
          infit: 1.02,
          outfit: 0.99,
          sX2: 6.81,
          sX2PValue: 0.56,
          fitStatus: 'good',
          responseCount: 162,
          responderCount: 245
        }
      },
      {
        id: 'q_cal_3',
        title: 'Raft Leader Election Term Split',
        track: 'fullstack',
        roundType: 'system_design',
        currentA: 1.9,
        currentB: 1.8,
        currentC: 0.0,
        calibrationStatus: 'expert_estimate',
        calibratedResponseCount: 12,
        seA: null,
        seB: null,
        infit: null,
        outfit: null,
        sX2: null,
        proposedParams: null
      }
    ]
  };

  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === '/users/admin/calibration-status') {
        return Promise.resolve({ data: { success: true, data: mockCalibrationPayload } });
      }
      if (url === '/users/admin/approval-queue') {
        return Promise.resolve({ data: { success: true, data: [] } });
      }
      if (url === '/users/admin/llm-usage') {
        return Promise.resolve({ data: { success: true, data: { recentEvaluations: [] } } });
      }
      return Promise.resolve({ data: { success: true, data: { status: 'UP', latencyMs: 12 } } });
    });
    api.post.mockResolvedValue({ data: { success: true, data: { approvedCount: 1 } } });
  });

  it('renders IRT Calibration tab with per-item status badges, old vs new a/b, SE, fit stats, and explicit approval', async () => {
    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>
    );

    const calTab = await screen.findByRole('button', { name: /IRT Calibration/i });
    fireEvent.click(calTab);

    await waitFor(() => {
      expect(screen.getByTestId('irt-calibration-tab')).toBeInTheDocument();
      expect(screen.getAllByText('PostgreSQL Isolation Levels').length).toBeGreaterThanOrEqual(1);
    });

    // Verifies per-item calibration status badges appear
    expect(screen.getAllByText('Empirically Calibrated').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Pending Review').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Expert Estimate').length).toBeGreaterThanOrEqual(1);

    // Verifies proposed old vs new a/b and SE/fit metrics are visible
    expect(screen.getByText('1.64')).toBeInTheDocument();
    expect(screen.getByText('-0.18')).toBeInTheDocument();
    expect(screen.getByText(/SE ±0\.165/)).toBeInTheDocument();
    expect(screen.getByText(/1\.02 \/ 0\.99/)).toBeInTheDocument();

    // Explicitly click Approve on the pending item
    const approveBtn = screen.getByRole('button', { name: /^Approve$/i });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/users/admin/calibration/approve', {
        questionIds: ['q_cal_2']
      });
    });
  });
});
