import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Sparkles,
  RotateCcw,
  FileBarChart2,
  Network,
  Scale,
  Atom,
  ShieldCheck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { publicAPI } from '../../services/api';

const DEMO_CREDS = {
  candidate: { email: 'candidate@adaptiq.ai', password: 'Candidate@123456' },
  recruiter: { email: 'recruiter@adaptiq.ai', password: 'Recruiter@123456' },
  admin: { email: 'admin@adaptiq.ai', password: 'Admin@123456' }
};

export const DemoModeBar = () => {
  const demoEnabled =
    import.meta.env.VITE_DEMO_MODE !== 'false';

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, login } = useAuth();

  const [demoInfo, setDemoInfo] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const fetchDemoStatus = async () => {
    try {
      const res = await publicAPI.getDemoStatus();
      if (res.data?.success && res.data?.data) {
        setDemoInfo(res.data.data);
        return res.data.data;
      }
    } catch {
      // Ignore if offline during initial boot
    }
    return null;
  };

  useEffect(() => {
    if (demoEnabled) {
      fetchDemoStatus();
    }
  }, [demoEnabled]);

  if (!demoEnabled) return null;

  const ensureRoleLogin = async (targetRole) => {
    if (user?.role === targetRole && localStorage.getItem('adaptiq_access_token')) {
      return;
    }
    const creds = DEMO_CREDS[targetRole];
    if (!creds) return;
    await login(creds.email, creds.password);
  };

  const handleJump = async (actionKey, targetRole, getDestination) => {
    setBusyAction(actionKey);
    setToastMsg('');
    try {
      const latest = demoInfo?.demoSessionId ? demoInfo : await fetchDemoStatus();
      if (targetRole) {
        await ensureRoleLogin(targetRole);
      }
      navigate(getDestination(latest || {}));
    } catch (err) {
      setToastMsg(err?.message || 'Demo login failed.');
    } finally {
      setBusyAction('');
    }
  };

  const handleResetDemo = async () => {
    setBusyAction('reset');
    setToastMsg('');
    try {
      const res = await publicAPI.resetDemo();
      await queryClient.invalidateQueries();
      const freshData = res.data?.data || {};
      await fetchDemoStatus();
      setToastMsg('Demo reset!');
      if (freshData.demoSessionId) {
        await ensureRoleLogin('candidate');
        navigate(`/interview/${freshData.demoSessionId}`);
      }
    } catch (err) {
      setToastMsg(err?.response?.data?.message || 'Demo reset failed.');
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div
      data-testid="demo-mode-bar"
      className="bg-[#071322] border-b border-[#1B3A60] px-4 py-2 text-xs text-slate-200"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold bg-[#52D68A]/15 text-[#52D68A] border border-[#52D68A]/30 text-[11px]">
            <Sparkles className="w-3 h-3" />
            DEMO MODE
          </span>

          <button
            type="button"
            data-testid="demo-jump-report"
            disabled={Boolean(busyAction)}
            onClick={() =>
              handleJump('report', 'candidate', (info) =>
                info.demoSessionId ? `/interview/${info.demoSessionId}` : '/candidate/dashboard'
              )
            }
            className="px-2.5 py-1 rounded-lg bg-[#0F2238] hover:bg-[#163150] border border-[#1B3A60] text-slate-100 font-semibold transition flex items-center gap-1 disabled:opacity-60"
          >
            <FileBarChart2 className="w-3.5 h-3.5 text-[#52D68A]" />
            <span>{busyAction === 'report' ? 'Opening...' : 'Prefilled Report + SHAP'}</span>
          </button>

          <button
            type="button"
            data-testid="demo-jump-skill-graph"
            disabled={Boolean(busyAction)}
            onClick={() => handleJump('graph', 'candidate', () => '/skills/graph')}
            className="px-2.5 py-1 rounded-lg bg-[#0F2238] hover:bg-[#163150] border border-[#1B3A60] text-slate-100 font-semibold transition flex items-center gap-1 disabled:opacity-60"
          >
            <Network className="w-3.5 h-3.5 text-sky-400" />
            <span>{busyAction === 'graph' ? 'Opening...' : 'Skill Graph Root Cause'}</span>
          </button>

          <button
            type="button"
            data-testid="demo-jump-recruiter"
            disabled={Boolean(busyAction)}
            onClick={() =>
              handleJump('recruiter', 'recruiter', (info) =>
                info.flaggedSessionId
                  ? `/recruiter/review/${info.flaggedSessionId}`
                  : '/recruiter/dashboard'
              )
            }
            className="px-2.5 py-1 rounded-lg bg-[#0F2238] hover:bg-[#163150] border border-[#1B3A60] text-slate-100 font-semibold transition flex items-center gap-1 disabled:opacity-60"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>{busyAction === 'recruiter' ? 'Opening...' : 'Recruiter Review'}</span>
          </button>

          <button
            type="button"
            data-testid="demo-jump-fairness"
            disabled={Boolean(busyAction)}
            onClick={() => handleJump('fairness', 'admin', () => '/admin/fairness?tab=dif')}
            className="px-2.5 py-1 rounded-lg bg-[#0F2238] hover:bg-[#163150] border border-[#1B3A60] text-slate-100 font-semibold transition flex items-center gap-1 disabled:opacity-60"
          >
            <Scale className="w-3.5 h-3.5 text-rose-400" />
            <span>{busyAction === 'fairness' ? 'Opening...' : 'Fairness DIF Audit'}</span>
          </button>

          <button
            type="button"
            data-testid="demo-jump-science"
            disabled={Boolean(busyAction)}
            onClick={() => navigate('/science')}
            className="px-2.5 py-1 rounded-lg bg-[#0F2238] hover:bg-[#163150] border border-[#1B3A60] text-slate-100 font-semibold transition flex items-center gap-1"
          >
            <Atom className="w-3.5 h-3.5 text-purple-400" />
            <span>About Science</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {toastMsg && (
            <span className="text-[11px] font-semibold text-[#52D68A]" data-testid="demo-reset-toast">
              {toastMsg}
            </span>
          )}
          <button
            type="button"
            data-testid="demo-reset-btn"
            disabled={busyAction === 'reset'}
            onClick={handleResetDemo}
            className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold transition flex items-center gap-1.5 disabled:opacity-60"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${busyAction === 'reset' ? 'animate-spin' : ''}`} />
            <span>{busyAction === 'reset' ? 'Resetting...' : 'Reset Demo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default DemoModeBar;
