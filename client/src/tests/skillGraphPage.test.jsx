import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import SkillGraphPage from '../pages/SkillGraphPage';
import api from '../services/api';

// Ensure ResizeObserver is mocked for reactflow
if (!window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Mock the services/api module
vi.mock('../services/api', () => {
  const mockApi = {
    get: vi.fn(),
    post: vi.fn()
  };
  return {
    default: mockApi,
    api: mockApi
  };
});

describe('SkillGraphPage Component Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockGraphData = {
    success: true,
    data: {
      nodes: [
        {
          id: 'skill_node_1',
          data: { label: 'Node.js Systems', category: 'Backend', difficulty: 'Foundational' },
          position: { x: 50, y: 50 }
        },
        {
          id: 'skill_node_2',
          data: { label: 'Distributed Redis', category: 'Backend', difficulty: 'Advanced' },
          position: { x: 150, y: 150 }
        }
      ],
      edges: [
        { id: 'edge_1_2', source: 'skill_node_1', target: 'skill_node_2' }
      ],
      categories: ['All', 'Backend', 'Frontend'],
      totalSkills: 2,
      totalPrerequisiteEdges: 1,
      provenMasteries: {
        skill_node_1: { mastery: 0.85, proven: true }
      }
    }
  };

  it('renders skill graph page and fetches taxonomy DAG via services/api', async () => {
    api.get.mockResolvedValueOnce({ data: mockGraphData });

    render(
      <BrowserRouter>
        <SkillGraphPage />
      </BrowserRouter>
    );

    // Verify header renders
    expect(screen.getByText('Skill Dependency Graph')).toBeInTheDocument();
    expect(screen.getByText('Directed Acyclic Graph (DAG)')).toBeInTheDocument();

    // Verify api was called on /skills/graph
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/skills/graph', { params: {} });
    });

    // Verify stats strip renders total skills label
    expect(screen.getByText('Total Skills')).toBeInTheDocument();
  });

  it('displays error state when api fetch fails', async () => {
    api.get.mockRejectedValueOnce({
      response: { data: { message: 'Failed to retrieve skill taxonomy graph' } }
    });

    render(
      <BrowserRouter>
        <SkillGraphPage />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Failed to Load Skill Graph')).toBeInTheDocument();
      expect(screen.getByText('Failed to retrieve skill taxonomy graph')).toBeInTheDocument();
    });
  });
});

