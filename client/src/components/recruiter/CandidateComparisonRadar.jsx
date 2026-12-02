import React, { memo, useMemo } from 'react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  Tooltip
} from 'recharts';

const DEFAULT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899'];

const CandidateComparisonRadar = memo(function CandidateComparisonRadar({
  data,
  selectedCandidates = [],
  colors = DEFAULT_COLORS
}) {
  const seriesConfigs = useMemo(
    () =>
      selectedCandidates.map((c, idx) => ({
        key: c.id || c.name,
        name: c.name,
        color: colors[idx % colors.length]
      })),
    [selectedCandidates, colors]
  );

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data}>
          <PolarGrid stroke="#334155" />
          <PolarAngleAxis dataKey="metric" stroke="#94a3b8" tick={{ fontSize: 10 }} />
          <PolarRadiusAxis stroke="#475569" angle={30} domain={[0, 100]} />
          {seriesConfigs.map((s) => (
            <Radar
              key={s.key}
              name={s.name}
              dataKey={s.name}
              stroke={s.color}
              fill={s.color}
              fillOpacity={0.25}
            />
          ))}
          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              borderColor: '#334155',
              borderRadius: 8,
              fontSize: 12
            }}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
});

export default CandidateComparisonRadar;
