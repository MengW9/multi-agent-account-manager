import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { AccountRecord } from "../../types";
import { autoLayoutNodes, topologicalSortNodeIds } from "./studioLayout";
import { runSingleStudioNode } from "./studioRunner";
import {
  STUDIO_NODE_META,
  STUDIO_NODE_ORDER,
  makeStudioId,
  type StudioFlowEdge,
  type StudioFlowNode,
  type StudioNodeData,
  type StudioNodeKind,
  type StudioProject,
} from "./studioTypes";
import "./studio.css";

interface StudioCanvasProps {
  project: StudioProject;
  accounts: AccountRecord[];
  onProjectChange: (next: StudioProject) => void;
  onNotify: (msg: string) => void;
  onImportProjectJson: (proj: StudioProject) => void;
}

function StudioNodeView({ data, selected }: NodeProps<StudioFlowNode>) {
  const meta = STUDIO_NODE_META[data.kind] ?? STUDIO_NODE_META.text;
  const accountLabel =
    data.providerId && data.accountUuid ? `${data.providerId}` : "";

  return (
    <div className={`diehao-studio-node ${selected ? "selected" : ""}`}>
      {data.kind !== "text" && data.kind !== "asset" && (
        <Handle type="target" position={Position.Left} />
      )}
      <div className="diehao-studio-node-head">
        <span
          className="diehao-studio-node-badge"
          style={{ backgroundColor: meta.accent }}
        >
          {meta.badge}
        </span>
        <span className="diehao-studio-node-title" title={data.title}>
          {data.title}
        </span>
        <span
          className={`diehao-studio-status-dot ${data.status}`}
          title={data.status}
        />
      </div>
      <div className="diehao-studio-node-body">
        {data.kind === "asset" && data.imageDataUrl && (
          <img
            src={data.imageDataUrl}
            alt={data.imageName ?? "asset"}
            className="diehao-studio-node-thumb"
          />
        )}
        <div className="diehao-studio-node-preview">
          {data.output
            ? data.output
            : data.prompt || (data.kind === "asset" ? data.imageName || "点击右侧选择本地图片" : "点击右侧配置内容")}
        </div>
        {(data.aspectRatio || data.durationSecs || accountLabel) && (
          <div className="diehao-studio-node-meta">
            {accountLabel && (
              <span className="diehao-studio-chip">账号: {accountLabel}</span>
            )}
            {data.aspectRatio && (
              <span className="diehao-studio-chip">{data.aspectRatio}</span>
            )}
            {data.durationSecs ? (
              <span className="diehao-studio-chip">{data.durationSecs}s</span>
            ) : null}
          </div>
        )}
        {data.status === "error" && data.error && (
          <div className="diehao-studio-node-error">{data.error}</div>
        )}
      </div>
      {data.kind !== "export" && (
        <Handle type="source" position={Position.Right} />
      )}
    </div>
  );
}

const NODE_TYPES = { studioNode: StudioNodeView };

export const StudioCanvas: React.FC<StudioCanvasProps> = ({
  project,
  accounts,
  onProjectChange,
  onNotify,
  onImportProjectJson,
}) => {
  const [nodes, setNodes, onNodesChange] = useNodesState<StudioFlowNode>(project.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<StudioFlowEdge>(project.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const lastProjectIdRef = useRef<string>(project.id);

  // Why: 切换左侧画布项目时重置 ReactFlow 内部节点/连线状态，避免不同项目串数据。
  useEffect(() => {
    if (lastProjectIdRef.current !== project.id) {
      lastProjectIdRef.current = project.id;
      setNodes(project.nodes);
      setEdges(project.edges);
      setSelectedNodeId(null);
    }
  }, [project.id, project.nodes, project.edges, setNodes, setEdges]);

  // Why: 将节点拖动/连线/删除等变化实时持久化回 localStorage。
  useEffect(() => {
    if (lastProjectIdRef.current !== project.id) return;
    if (nodes !== project.nodes || edges !== project.edges) {
      onProjectChange({ ...project, nodes, edges, updatedAt: Date.now() });
    }
  }, [nodes, edges]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      setEdges((prev) => addEdge({ ...conn, id: makeStudioId("e") }, prev));
    },
    [setEdges]
  );

  const handleAddNode = useCallback(
    (kind: StudioNodeKind) => {
      const meta = STUDIO_NODE_META[kind];
      const offset = (nodes.length % 6) * 32;
      const newNode: StudioFlowNode = {
        id: makeStudioId("n"),
        type: "studioNode",
        position: { x: 140 + offset, y: 120 + offset },
        data: {
          kind,
          title: meta.defaultTitle,
          prompt: meta.defaultPrompt,
          aspectRatio: kind === "ai_image" || kind === "ai_video" ? "16:9" : undefined,
          durationSecs: kind === "ai_video" ? 10 : undefined,
          candidateCount: kind === "ai_image" ? 1 : undefined,
          status: "idle",
        },
      };
      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeId(newNode.id);
    },
    [nodes.length, setNodes]
  );

  const handleAutoLayout = useCallback(() => {
    setNodes((prev) => autoLayoutNodes(prev, edges, "LR"));
    onNotify("已自动排版画布节点");
  }, [edges, setNodes, onNotify]);

  const patchNodeData = useCallback(
    (nodeId: string, patch: Partial<StudioNodeData>) => {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId
            ? { ...n, data: { ...n.data, ...patch, updatedAt: Date.now() } }
            : n
        )
      );
    },
    [setNodes]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
      setSelectedNodeId((cur) => (cur === nodeId ? null : cur));
    },
    [setNodes, setEdges]
  );

  const handleRunWorkflow = useCallback(async () => {
    if (isRunning) return;
    let orderedIds: string[];
    try {
      orderedIds = topologicalSortNodeIds(nodes, edges);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : String(err));
      return;
    }

    setIsRunning(true);
    const outputs = new Map<string, string>();
    let workingNodes: StudioFlowNode[] = nodes.map((n) => ({
      ...n,
      data: { ...n.data, status: "idle", error: undefined },
    }));
    setNodes(workingNodes);

    try {
      for (const nodeId of orderedIds) {
        const node = workingNodes.find((n) => n.id === nodeId);
        if (!node) continue;

        workingNodes = workingNodes.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, status: "running", error: undefined } } : n
        );
        setNodes(workingNodes);

        try {
          const out = await runSingleStudioNode(node, workingNodes, edges, outputs);
          outputs.set(nodeId, out);
          workingNodes = workingNodes.map((n) =>
            n.id === nodeId
              ? { ...n, data: { ...n.data, status: "done", output: out, error: undefined, updatedAt: Date.now() } }
              : n
          );
          setNodes(workingNodes);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          workingNodes = workingNodes.map((n) =>
            n.id === nodeId
              ? { ...n, data: { ...n.data, status: "error", error: message, updatedAt: Date.now() } }
              : n
          );
          setNodes(workingNodes);
          onNotify(`节点「${node.data.title}」执行失败：${message}`);
          return;
        }
      }
      onNotify("工作流执行完成");
    } finally {
      setIsRunning(false);
    }
  }, [isRunning, nodes, edges, setNodes, onNotify]);

  const handleRunSingleNode = useCallback(
    async (node: StudioFlowNode) => {
      if (isRunning) return;
      setIsRunning(true);
      patchNodeData(node.id, { status: "running", error: undefined });
      try {
        const outputs = new Map<string, string>();
        const out = await runSingleStudioNode(node, nodes, edges, outputs);
        patchNodeData(node.id, { status: "done", output: out, error: undefined });
        onNotify(`节点「${node.data.title}」执行完成`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        patchNodeData(node.id, { status: "error", error: message });
        onNotify(`执行失败：${message}`);
      } finally {
        setIsRunning(false);
      }
    },
    [isRunning, patchNodeData, nodes, edges, onNotify]
  );

  const handleExportJson = useCallback(() => {
    const payload: StudioProject = { ...project, nodes, edges, updatedAt: Date.now() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name.replace(/[\\/:*?"<>|]/g, "_") || "studio-workflow"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("已导出工作流 JSON");
  }, [project, nodes, edges, onNotify]);

  const handleImportFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as StudioProject;
          if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
            throw new Error("格式无效：缺少 nodes 或 edges");
          }
          onImportProjectJson({
            id: makeStudioId("proj"),
            name: parsed.name || file.name.replace(/\.json$/i, ""),
            updatedAt: Date.now(),
            nodes: parsed.nodes,
            edges: parsed.edges,
          });
          onNotify("已导入工作流 JSON");
        } catch (err) {
          onNotify(`导入失败：${err instanceof Error ? err.message : String(err)}`);
        }
      };
      reader.readAsText(file);
    },
    [onImportProjectJson, onNotify]
  );

  const handleAssetImagePick = useCallback(
    (nodeId: string, e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        patchNodeData(nodeId, {
          imageName: file.name,
          imageDataUrl: String(reader.result),
        });
      };
      reader.readAsDataURL(file);
    },
    [patchNodeData]
  );

  const boundAccountKey =
    selectedNode?.data.providerId && selectedNode?.data.accountUuid
      ? `${selectedNode.data.providerId}:${selectedNode.data.accountUuid}`
      : "";

  return (
    <div className="diehao-studio-root">
      <div className="diehao-studio-toolbar">
        <div className="diehao-studio-toolbar-group">
          <span className="diehao-studio-title" title={project.name}>
            {project.name}
          </span>
          {STUDIO_NODE_ORDER.map((kind) => (
            <button
              key={kind}
              type="button"
              className="diehao-studio-btn"
              onClick={() => handleAddNode(kind)}
            >
              + {STUDIO_NODE_META[kind].label}
            </button>
          ))}
        </div>
        <div className="diehao-studio-toolbar-group">
          <button
            type="button"
            className="diehao-studio-btn"
            onClick={handleAutoLayout}
          >
            自动排版
          </button>
          <button
            type="button"
            className="diehao-studio-btn"
            onClick={() => importInputRef.current?.click()}
          >
            导入
          </button>
          <button
            type="button"
            className="diehao-studio-btn"
            onClick={handleExportJson}
          >
            导出
          </button>
          <button
            type="button"
            className="diehao-studio-btn primary"
            disabled={isRunning}
            onClick={handleRunWorkflow}
          >
            {isRunning ? "运行中..." : "运行工作流"}
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            style={{ display: "none" }}
            onChange={handleImportFile}
          />
        </div>
      </div>

      <div className="diehao-studio-body">
        <div className="diehao-studio-canvas-wrap">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={handleConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
            deleteKeyCode={["Backspace", "Delete"]}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        {selectedNode && (
          <aside className="diehao-studio-inspector">
            <h4>
              节点属性 · {STUDIO_NODE_META[selectedNode.data.kind]?.label ?? selectedNode.data.kind}
            </h4>
            <div className="diehao-studio-field">
              <label>节点名称</label>
              <input
                className="diehao-studio-input"
                value={selectedNode.data.title}
                onChange={(e) => patchNodeData(selectedNode.id, { title: e.target.value })}
              />
            </div>

            {selectedNode.data.kind === "asset" && (
              <div className="diehao-studio-field">
                <label>本地参考图</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleAssetImagePick(selectedNode.id, e)}
                />
                {selectedNode.data.imageDataUrl && (
                  <img
                    src={selectedNode.data.imageDataUrl}
                    alt={selectedNode.data.imageName ?? "preview"}
                    className="diehao-studio-node-thumb"
                    style={{ height: 120 }}
                  />
                )}
              </div>
            )}

            {(selectedNode.data.kind === "ai_write" ||
              selectedNode.data.kind === "ai_image" ||
              selectedNode.data.kind === "ai_video") && (
              <div className="diehao-studio-field">
                <label>绑定执行账号</label>
                <select
                  className="diehao-studio-select"
                  value={boundAccountKey}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      patchNodeData(selectedNode.id, {
                        providerId: undefined,
                        accountUuid: undefined,
                      });
                      return;
                    }
                    const [providerId, ...rest] = val.split(":");
                    patchNodeData(selectedNode.id, {
                      providerId,
                      accountUuid: rest.join(":"),
                    });
                  }}
                >
                  <option value="">-- 请选择已登录账号 --</option>
                  {accounts.map((acc) => (
                    <option
                      key={`${acc.providerId}:${acc.uuid}`}
                      value={`${acc.providerId}:${acc.uuid}`}
                    >
                      [{acc.providerId}] {acc.alias || acc.uuid.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(selectedNode.data.kind === "ai_image" ||
              selectedNode.data.kind === "ai_video") && (
              <div className="diehao-studio-row">
                <div className="diehao-studio-field" style={{ flex: 1 }}>
                  <label>画面比例</label>
                  <select
                    className="diehao-studio-select"
                    value={selectedNode.data.aspectRatio ?? "16:9"}
                    onChange={(e) =>
                      patchNodeData(selectedNode.id, { aspectRatio: e.target.value })
                    }
                  >
                    <option value="16:9">16:9</option>
                    <option value="9:16">9:16</option>
                    <option value="1:1">1:1</option>
                    <option value="4:3">4:3</option>
                  </select>
                </div>
                {selectedNode.data.kind === "ai_video" && (
                  <div className="diehao-studio-field" style={{ flex: 1 }}>
                    <label>时长 (秒)</label>
                    <input
                      className="diehao-studio-input"
                      type="number"
                      min={1}
                      max={600}
                      value={selectedNode.data.durationSecs ?? 10}
                      onChange={(e) =>
                        patchNodeData(selectedNode.id, {
                          durationSecs: Math.max(1, Math.min(600, Number(e.target.value) || 10)),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )}

            <div className="diehao-studio-field">
              <label>提示词 / 内容（支持 {"{{input}}"} 引用上游）</label>
              <textarea
                className="diehao-studio-textarea"
                value={selectedNode.data.prompt}
                onChange={(e) => patchNodeData(selectedNode.id, { prompt: e.target.value })}
              />
            </div>

            <div className="diehao-studio-row">
              <button
                type="button"
                className="diehao-studio-btn primary"
                style={{ flex: 1 }}
                disabled={isRunning}
                onClick={() => handleRunSingleNode(selectedNode)}
              >
                仅运行此节点
              </button>
              <button
                type="button"
                className="diehao-studio-btn danger"
                onClick={() => handleDeleteNode(selectedNode.id)}
              >
                删除
              </button>
            </div>

            {selectedNode.data.output && (
              <div className="diehao-studio-field">
                <label>输出预览</label>
                <div className="diehao-studio-output">{selectedNode.data.output}</div>
                <button
                  type="button"
                  className="diehao-studio-btn"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(selectedNode.data.output ?? "")
                      .then(() => onNotify("已复制输出内容"))
                      .catch(() => onNotify("复制失败"));
                  }}
                >
                  复制输出
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
