import React, { memo, useEffect, useCallback } from 'react';
import ReactFlow, {
  Controls,
  Background,
  MiniMap,
  useNodesState,
  useEdgesState
} from 'reactflow';
import 'reactflow/dist/style.css';

const SkillGraphCanvas = memo(function SkillGraphCanvas({
  nodes,
  edges,
  onNodeClick
}) {
  const [flowNodes, setNodes, onNodesChange] = useNodesState(nodes || []);
  const [flowEdges, setEdges, onEdgesChange] = useEdgesState(edges || []);

  useEffect(() => {
    setNodes(nodes || []);
    setEdges(edges || []);
  }, [nodes, edges, setNodes, setEdges]);

  const minimapNodeColor = useCallback((n) => {
    const status = n.data?.status;
    if (status === 'mastered') return '#10B981';
    if (status === 'developing') return '#F59E0B';
    if (status === 'gap') return '#EF4444';
    return '#475569';
  }, []);

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={flowEdges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeClick={onNodeClick}
      fitView
      minZoom={0.2}
      maxZoom={1.8}
      className="bg-[#071322]"
    >
      <Background color="#1E3E62" gap={24} size={1.2} />
      <Controls className="!bg-[#0E2238] !border-[#1E3E62] !rounded-xl !fill-white" />
      <MiniMap
        nodeColor={minimapNodeColor}
        maskColor="rgba(11, 25, 44, 0.75)"
        className="!bg-[#0E2238] !border-[#1E3E62] !rounded-xl"
      />
    </ReactFlow>
  );
});

export default SkillGraphCanvas;
