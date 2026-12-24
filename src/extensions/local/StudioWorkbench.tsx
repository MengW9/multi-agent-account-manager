import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AccountRecord } from "../../types";
import { StudioCanvas } from "./StudioCanvas";
import {
  STUDIO_NODE_META,
  createProjectFromTemplate,
  formatProjectTime,
  makeStudioId,
  type StudioAsset,
  type StudioCapability,
  type StudioProject,
  type StudioStore,
  type StudioTaskRecord,
  type StudioTemplateId,
  type StudioWorkbenchSection,
} from "./studioTypes";
import "./studio.css";

interface StudioWorkbenchProps {
  initialStore: StudioStore;
  initialSection: StudioWorkbenchSection;
  initialEditingProjectId: string | null;
  accounts: AccountRecord[];
  onStoreChange: (next: StudioStore) => void;
  onSectionChange: (next: StudioWorkbenchSection) => void;
  onEditingProjectChange: (nextId: string | null) => void;
  onJumpToChats: () => void;
}

const NAV_ITEMS: Array<{ id: StudioWorkbenchSection; label: string }> = [
  { id: "apps", label: "我的应用" },
  { id: "projects", label: "最近项目" },
  { id: "capabilities", label: "能力池" },
  { id: "assets", label: "素材库" },
  { id: "tasks", label: "任务中心" },
];

export const StudioWorkbench: React.FC<StudioWorkbenchProps> = ({
  initialStore,
  initialSection,
  initialEditingProjectId,
  accounts,
  onStoreChange,
  onSectionChange,
  onEditingProjectChange,
  onJumpToChats,
}) => {
  const [store, setStore] = useState<StudioStore>(initialStore);
  const [section, setSectionState] = useState<StudioWorkbenchSection>(initialSection);
  const [editingProjectId, setEditingProjectIdState] = useState<string | null>(
    initialEditingProjectId
  );
  const [searchText, setSearchText] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const assetImageRef = useRef<HTMLInputElement | null>(null);

  const setSection = (next: StudioWorkbenchSection) => {
    setSectionState(next);
    onSectionChange(next);
  };

  const setEditingProjectId = (nextId: string | null) => {
    setEditingProjectIdState(nextId);
    onEditingProjectChange(nextId);
  };

  // Why: 不能调用宿主 ctx.showToast，因为宿主会触发整页 innerHTML 重绘并销毁 React 挂载点导致跳回首页。
  const onNotify = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // 能力池表单状态
  const [capName, setCapName] = useState("");
  const [capKind, setCapKind] = useState<"ai_write" | "ai_image" | "ai_video">("ai_video");
  const [capAccountKey, setCapAccountKey] = useState("");
  const [capRatio, setCapRatio] = useState("16:9");
  const [capDuration, setCapDuration] = useState(10);

  // 素材库文本表单
  const [assetTextName, setAssetTextName] = useState("");
  const [assetTextBody, setAssetTextBody] = useState("");

  const commitStore = (updater: (prev: StudioStore) => StudioStore) => {
    setStore((prev) => {
      const next = updater(prev);
      onStoreChange(next);
      return next;
    });
  };

  const onlineAccounts = useMemo(
    () => accounts.filter((a) => a.authState === "authenticated"),
    [accounts]
  );

  const sortedProjects = useMemo(
    () => [...store.projects].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)),
    [store.projects]
  );

  const filteredProjects = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return sortedProjects;
    return sortedProjects.filter((p) => p.name.toLowerCase().includes(q));
  }, [sortedProjects, searchText]);

  const latestProject = sortedProjects[0] ?? null;
  const editingProject = useMemo(
    () => (editingProjectId ? store.projects.find((p) => p.id === editingProjectId) ?? null : null),
    [editingProjectId, store.projects]
  );

  const openTemplate = (tpl: StudioTemplateId, title?: string) => {
    const proj = createProjectFromTemplate(tpl, title);
    commitStore((prev) => ({
      ...prev,
      activeProjectId: proj.id,
      projects: [proj, ...prev.projects],
    }));
    setEditingProjectId(proj.id);
    onNotify(`已创建「${proj.name}」`);
  };

  const handleOpenProject = (projId: string) => {
    commitStore((prev) => ({ ...prev, activeProjectId: projId }));
    setEditingProjectId(projId);
  };

  const handleDeleteProject = (projId: string) => {
    if (store.projects.length <= 1) {
      onNotify("至少保留一个画布项目");
      return;
    }
    commitStore((prev) => {
      const remaining = prev.projects.filter((p) => p.id !== projId);
      return {
        ...prev,
        activeProjectId:
          prev.activeProjectId === projId ? remaining[0].id : prev.activeProjectId,
        projects: remaining,
      };
    });
    if (editingProjectId === projId) setEditingProjectId(null);
    onNotify("已删除画布项目");
  };

  const handleDuplicateProject = (proj: StudioProject) => {
    const clone: StudioProject = {
      ...proj,
      id: makeStudioId("proj"),
      name: `${proj.name} (副本)`,
      version: 1,
      updatedAt: Date.now(),
    };
    commitStore((prev) => ({
      ...prev,
      activeProjectId: clone.id,
      projects: [clone, ...prev.projects],
    }));
    onNotify("已复制画布项目");
  };

  const handleProjectChange = (next: StudioProject) => {
    commitStore((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === next.id ? next : p)),
    }));
  };

  const handleTaskRecorded = (task: StudioTaskRecord) => {
    commitStore((prev) => ({
      ...prev,
      tasks: [task, ...prev.tasks].slice(0, 100),
    }));
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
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
        const proj: StudioProject = {
          id: makeStudioId("proj"),
          name: parsed.name || file.name.replace(/\.json$/i, ""),
          version: typeof parsed.version === "number" ? parsed.version : 1,
          updatedAt: Date.now(),
          nodes: parsed.nodes,
          edges: parsed.edges,
        };
        commitStore((prev) => ({
          ...prev,
          activeProjectId: proj.id,
          projects: [proj, ...prev.projects],
        }));
        setEditingProjectId(proj.id);
        onNotify("已导入并打开画布项目");
      } catch (err) {
        onNotify(`导入失败：${err instanceof Error ? err.message : String(err)}`);
      }
    };
    reader.readAsText(file);
  };

  const handleAddCapability = () => {
    if (!capName.trim()) {
      onNotify("请输入能力名称");
      return;
    }
    if (!capAccountKey) {
      onNotify("请选择绑定账号");
      return;
    }
    const [providerId, ...rest] = capAccountKey.split(":");
    const accountUuid = rest.join(":");
    const acc = accounts.find((a) => a.providerId === providerId && a.uuid === accountUuid);
    const nextCap: StudioCapability = {
      id: makeStudioId("cap"),
      name: capName.trim(),
      kind: capKind,
      providerId,
      accountUuid,
      accountLabel: acc ? `[${acc.providerId}] ${acc.alias || acc.uuid.slice(0, 6)}` : providerId,
      aspectRatio: capKind === "ai_image" || capKind === "ai_video" ? capRatio : undefined,
      durationSecs: capKind === "ai_video" ? capDuration : undefined,
      createdAt: Date.now(),
    };
    commitStore((prev) => ({ ...prev, capabilities: [nextCap, ...prev.capabilities] }));
    setCapName("");
    onNotify("已添加能力池预设");
  };

  const handleAddImageAsset = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const nextAsset: StudioAsset = {
        id: makeStudioId("asset"),
        name: file.name,
        kind: "image",
        dataUrl: String(reader.result),
        createdAt: Date.now(),
      };
      commitStore((prev) => ({ ...prev, assets: [nextAsset, ...prev.assets] }));
      onNotify("已添加图片到素材库");
    };
    reader.readAsDataURL(file);
  };

  const handleAddTextAsset = () => {
    if (!assetTextBody.trim()) {
      onNotify("请输入素材文案内容");
      return;
    }
    const nextAsset: StudioAsset = {
      id: makeStudioId("asset"),
      name: assetTextName.trim() || `提示词片段 ${formatProjectTime(Date.now())}`,
      kind: "text",
      text: assetTextBody.trim(),
      createdAt: Date.now(),
    };
    commitStore((prev) => ({ ...prev, assets: [nextAsset, ...prev.assets] }));
    setAssetTextName("");
    setAssetTextBody("");
    onNotify("已添加文案到素材库");
  };

  if (editingProject) {
    return (
      <div className="diehao-wb-shell">
        <StudioCanvas
          project={editingProject}
          accounts={accounts}
          capabilities={store.capabilities}
          assets={store.assets}
          onBack={() => setEditingProjectId(null)}
          onProjectChange={handleProjectChange}
          onTaskRecorded={handleTaskRecorded}
          onNotify={onNotify}
          onImportProjectJson={(proj) => {
            commitStore((prev) => ({
              ...prev,
              activeProjectId: proj.id,
              projects: [proj, ...prev.projects],
            }));
            setEditingProjectId(proj.id);
          }}
        />
        {toastMsg && <div className="diehao-wb-toast">{toastMsg}</div>}
      </div>
    );
  }

  return (
    <div className="diehao-wb-shell">
      <aside className="diehao-wb-sidebar">
        <div className="diehao-wb-sidebar-title">创作工作台</div>
        {NAV_ITEMS.map((item) => {
          const count =
            item.id === "projects"
              ? store.projects.length
              : item.id === "capabilities"
                ? store.capabilities.length
                : item.id === "assets"
                  ? store.assets.length
                  : item.id === "tasks"
                    ? store.tasks.length
                    : undefined;
          return (
            <button
              key={item.id}
              type="button"
              className={`diehao-wb-nav-btn ${section === item.id ? "active" : ""}`}
              onClick={() => setSection(item.id)}
            >
              <span>{item.label}</span>
              {typeof count === "number" && (
                <span className="diehao-wb-nav-count">{count}</span>
              )}
            </button>
          );
        })}
      </aside>

      <div className="diehao-wb-main">
        {section === "apps" && (
          <>
            <header className="diehao-wb-header">
              <div>
                <h2>创作工作台</h2>
                <p className="diehao-wb-subtitle">
                  统一编排文本创作、多图筛选、图生视频与多账号协作能力（在线账号{" "}
                  {onlineAccounts.length}/{accounts.length} · 能力池 {store.capabilities.length}{" "}
                  个）
                </p>
              </div>
              <div className="diehao-wb-actions">
                <button
                  type="button"
                  className="diehao-wb-btn"
                  onClick={() => openTemplate("blank")}
                >
                  + 新建空白画布
                </button>
                <button
                  type="button"
                  className="diehao-wb-btn"
                  onClick={() => openTemplate("short_film")}
                >
                  + 短片模板
                </button>
                <button
                  type="button"
                  className="diehao-wb-btn"
                  onClick={() => openTemplate("img2vid")}
                >
                  + 图生视频模板
                </button>
                <button
                  type="button"
                  className="diehao-wb-btn primary"
                  onClick={() => openTemplate("vertical_30s")}
                >
                  + 30s 竖屏多镜头模板
                </button>
              </div>
            </header>

            <div className="diehao-wb-hero-grid">
              <div className="diehao-wb-card">
                <div className="diehao-wb-card-head">
                  <span className="diehao-wb-card-title">无限画布工作流</span>
                  <span className="diehao-wb-pill">开源工作台</span>
                </div>
                <p className="diehao-wb-card-desc">
                  以节点 DAG 编排脚本扩写、关键帧生图与图生视频合成，本地持久化存储，零闭源依赖、零数据外发。
                </p>
                <div className="diehao-wb-card-btns">
                  {latestProject && (
                    <button
                      type="button"
                      className="diehao-wb-btn primary sm"
                      onClick={() => handleOpenProject(latestProject.id)}
                    >
                      继续：{latestProject.name}
                    </button>
                  )}
                  <button
                    type="button"
                    className="diehao-wb-btn soft sm"
                    onClick={() => openTemplate("short_film")}
                  >
                    新建短片项目
                  </button>
                  <button
                    type="button"
                    className="diehao-wb-btn soft sm"
                    onClick={() => openTemplate("vertical_30s")}
                  >
                    30s 竖屏多镜头
                  </button>
                </div>
              </div>

              <div className="diehao-wb-card">
                <div className="diehao-wb-card-head">
                  <span className="diehao-wb-card-title">多账号协同对话</span>
                  <span className="diehao-wb-pill green">
                    {onlineAccounts.length} 个账号
                  </span>
                </div>
                <p className="diehao-wb-card-desc">
                  快速切回多账号隔离对话与群聊编排，配合 Clash 独立端口代理池执行实时对比测试与内容生产。
                </p>
                <div className="diehao-wb-card-btns">
                  <button
                    type="button"
                    className="diehao-wb-btn primary sm"
                    onClick={onJumpToChats}
                  >
                    打开对话工作台
                  </button>
                  <button
                    type="button"
                    className="diehao-wb-btn soft sm"
                    onClick={() => setSection("capabilities")}
                  >
                    管理能力池
                  </button>
                </div>
              </div>
            </div>

            <section>
              <div className="diehao-wb-section-head">
                <h3>最近画布项目 ({sortedProjects.length})</h3>
                <button
                  type="button"
                  className="diehao-wb-btn sm"
                  onClick={() => setSection("projects")}
                >
                  查看全部
                </button>
              </div>
              <div className="diehao-wb-proj-grid">
                {sortedProjects.slice(0, 8).map((p) => (
                  <div key={p.id} className="diehao-wb-proj-card">
                    <div className="diehao-wb-card-head">
                      <span className="diehao-wb-proj-title" title={p.name}>
                        {p.name}
                      </span>
                      <span className="diehao-wb-pill gray">v{p.version ?? 1}</span>
                    </div>
                    <div className="diehao-wb-proj-meta">
                      {p.nodes.length} 个节点 · 更新于 {formatProjectTime(p.updatedAt)}
                    </div>
                    <div>
                      <button
                        type="button"
                        className="diehao-wb-btn primary sm"
                        onClick={() => handleOpenProject(p.id)}
                      >
                        打开画布
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {section === "projects" && (
          <>
            <header className="diehao-wb-header">
              <div>
                <h2>最近项目</h2>
                <p className="diehao-wb-subtitle">
                  共 {store.projects.length} 个本地画布项目，支持导入/导出 JSON 备份。
                </p>
              </div>
              <div className="diehao-wb-actions">
                <input
                  className="diehao-wb-search"
                  placeholder="搜索项目名称..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
                <button
                  type="button"
                  className="diehao-wb-btn"
                  onClick={() => importInputRef.current?.click()}
                >
                  导入 JSON
                </button>
                <button
                  type="button"
                  className="diehao-wb-btn primary"
                  onClick={() => openTemplate("blank")}
                >
                  + 新建空白画布
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  style={{ display: "none" }}
                  onChange={handleImportFile}
                />
              </div>
            </header>

            {filteredProjects.length === 0 ? (
              <div className="diehao-wb-empty">暂无匹配的画布项目</div>
            ) : (
              <div className="diehao-wb-proj-grid">
                {filteredProjects.map((p) => (
                  <div key={p.id} className="diehao-wb-proj-card">
                    <div className="diehao-wb-card-head">
                      <span className="diehao-wb-proj-title" title={p.name}>
                        {p.name}
                      </span>
                      <span className="diehao-wb-pill gray">v{p.version ?? 1}</span>
                    </div>
                    <div className="diehao-wb-proj-meta">
                      {p.nodes.length} 个节点 · 更新于 {formatProjectTime(p.updatedAt)}
                    </div>
                    <div className="diehao-wb-card-btns">
                      <button
                        type="button"
                        className="diehao-wb-btn primary sm"
                        onClick={() => handleOpenProject(p.id)}
                      >
                        打开画布
                      </button>
                      <button
                        type="button"
                        className="diehao-wb-btn sm"
                        onClick={() => handleDuplicateProject(p)}
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        className="diehao-wb-btn danger sm"
                        onClick={() => handleDeleteProject(p.id)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {section === "capabilities" && (
          <>
            <header className="diehao-wb-header">
              <div>
                <h2>能力池</h2>
                <p className="diehao-wb-subtitle">
                  将常用账号 + 默认比例/时长保存为预设，在画布节点右侧一键套用。
                </p>
              </div>
            </header>

            <div className="diehao-wb-form-row">
              <input
                className="diehao-wb-input"
                placeholder="预设名称（如 Muse-16:9-10s）"
                value={capName}
                onChange={(e) => setCapName(e.target.value)}
              />
              <select
                className="diehao-wb-select"
                value={capKind}
                onChange={(e) =>
                  setCapKind(e.target.value as "ai_write" | "ai_image" | "ai_video")
                }
              >
                <option value="ai_write">AI 写作</option>
                <option value="ai_image">AI 生图</option>
                <option value="ai_video">AI 生视频</option>
              </select>
              <select
                className="diehao-wb-select"
                value={capAccountKey}
                onChange={(e) => setCapAccountKey(e.target.value)}
              >
                <option value="">-- 选择账号 --</option>
                {accounts.map((acc) => (
                  <option
                    key={`${acc.providerId}:${acc.uuid}`}
                    value={`${acc.providerId}:${acc.uuid}`}
                  >
                    [{acc.providerId}] {acc.alias || acc.uuid.slice(0, 8)}
                  </option>
                ))}
              </select>
              {(capKind === "ai_image" || capKind === "ai_video") && (
                <select
                  className="diehao-wb-select"
                  value={capRatio}
                  onChange={(e) => setCapRatio(e.target.value)}
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                  <option value="4:3">4:3</option>
                </select>
              )}
              {capKind === "ai_video" && (
                <input
                  className="diehao-wb-input"
                  type="number"
                  min={1}
                  max={600}
                  style={{ width: 78 }}
                  value={capDuration}
                  onChange={(e) => setCapDuration(Math.max(1, Number(e.target.value) || 10))}
                />
              )}
              <button
                type="button"
                className="diehao-wb-btn primary sm"
                onClick={handleAddCapability}
              >
                + 添加预设
              </button>
            </div>

            {store.capabilities.length === 0 ? (
              <div className="diehao-wb-empty">
                还没有能力预设，在上方添加一个绑定账号即可复用。
              </div>
            ) : (
              <div className="diehao-wb-proj-grid">
                {store.capabilities.map((cap) => (
                  <div key={cap.id} className="diehao-wb-proj-card">
                    <div className="diehao-wb-card-head">
                      <span className="diehao-wb-proj-title">{cap.name}</span>
                      <span className="diehao-wb-pill">{STUDIO_NODE_META[cap.kind].label}</span>
                    </div>
                    <div className="diehao-wb-proj-meta">
                      {cap.accountLabel}
                      {cap.aspectRatio ? ` · ${cap.aspectRatio}` : ""}
                      {cap.durationSecs ? ` · ${cap.durationSecs}s` : ""}
                    </div>
                    <div>
                      <button
                        type="button"
                        className="diehao-wb-btn danger sm"
                        onClick={() =>
                          commitStore((prev) => ({
                            ...prev,
                            capabilities: prev.capabilities.filter((c) => c.id !== cap.id),
                          }))
                        }
                      >
                        移除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {section === "assets" && (
          <>
            <header className="diehao-wb-header">
              <div>
                <h2>素材库</h2>
                <p className="diehao-wb-subtitle">
                  管理参考图片与常用提示词片段，可在画布「素材」节点中直接选用。
                </p>
              </div>
              <div className="diehao-wb-actions">
                <button
                  type="button"
                  className="diehao-wb-btn primary"
                  onClick={() => assetImageRef.current?.click()}
                >
                  + 上传参考图
                </button>
                <input
                  ref={assetImageRef}
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={handleAddImageAsset}
                />
              </div>
            </header>

            <div className="diehao-wb-form-row">
              <input
                className="diehao-wb-input"
                placeholder="文案标题"
                value={assetTextName}
                onChange={(e) => setAssetTextName(e.target.value)}
              />
              <input
                className="diehao-wb-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="输入常用提示词 / 脚本片段..."
                value={assetTextBody}
                onChange={(e) => setAssetTextBody(e.target.value)}
              />
              <button
                type="button"
                className="diehao-wb-btn primary sm"
                onClick={handleAddTextAsset}
              >
                + 保存文案
              </button>
            </div>

            {store.assets.length === 0 ? (
              <div className="diehao-wb-empty">素材库为空，可上传参考图或保存常用提示词。</div>
            ) : (
              <div className="diehao-wb-proj-grid">
                {store.assets.map((asset) => (
                  <div key={asset.id} className="diehao-wb-proj-card">
                    {asset.kind === "image" && asset.dataUrl && (
                      <img
                        src={asset.dataUrl}
                        alt={asset.name}
                        className="diehao-studio-node-thumb"
                        style={{ height: 110 }}
                      />
                    )}
                    <div className="diehao-wb-card-head">
                      <span className="diehao-wb-proj-title" title={asset.name}>
                        {asset.name}
                      </span>
                      <span className="diehao-wb-pill gray">
                        {asset.kind === "image" ? "图片" : "文案"}
                      </span>
                    </div>
                    {asset.kind === "text" && asset.text && (
                      <div className="diehao-wb-proj-meta" style={{ maxHeight: 54, overflow: "hidden" }}>
                        {asset.text}
                      </div>
                    )}
                    <div className="diehao-wb-card-btns">
                      {asset.kind === "text" && asset.text && (
                        <button
                          type="button"
                          className="diehao-wb-btn sm"
                          onClick={() => {
                            navigator.clipboard
                              ?.writeText(asset.text ?? "")
                              .then(() => onNotify("已复制文案"))
                              .catch(() => onNotify("复制失败"));
                          }}
                        >
                          复制
                        </button>
                      )}
                      <button
                        type="button"
                        className="diehao-wb-btn danger sm"
                        onClick={() =>
                          commitStore((prev) => ({
                            ...prev,
                            assets: prev.assets.filter((a) => a.id !== asset.id),
                          }))
                        }
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {section === "tasks" && (
          <>
            <header className="diehao-wb-header">
              <div>
                <h2>任务中心</h2>
                <p className="diehao-wb-subtitle">
                  记录最近 {store.tasks.length} 次画布节点运行结果与耗时（仅存本机）。
                </p>
              </div>
              {store.tasks.length > 0 && (
                <button
                  type="button"
                  className="diehao-wb-btn danger"
                  onClick={() => commitStore((prev) => ({ ...prev, tasks: [] }))}
                >
                  清空记录
                </button>
              )}
            </header>

            {store.tasks.length === 0 ? (
              <div className="diehao-wb-empty">暂无运行记录，打开任意画布点击「运行工作流」后将在此显示。</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {store.tasks.map((t) => (
                  <div key={t.id} className="diehao-wb-proj-card">
                    <div className="diehao-wb-card-head">
                      <span className="diehao-wb-proj-title">
                        {t.projectName} · {t.nodeTitle}
                      </span>
                      <span
                        className={`diehao-wb-pill ${t.status === "done" ? "green" : "red"}`}
                      >
                        {t.status === "done" ? "已完成" : "失败"}
                      </span>
                    </div>
                    <div className="diehao-wb-proj-meta">
                      {formatProjectTime(t.createdAt)} · 耗时 {t.durationMs}ms
                    </div>
                    <div className="diehao-studio-output" style={{ maxHeight: 96 }}>
                      {t.summary}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {toastMsg && <div className="diehao-wb-toast">{toastMsg}</div>}
    </div>
  );
};
