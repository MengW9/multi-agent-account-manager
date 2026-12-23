import type { Edge, Node } from "@xyflow/react";

export type StudioNodeKind =
  | "text"
  | "asset"
  | "ai_write"
  | "ai_image"
  | "ai_video"
  | "export";

export type StudioRunStatus = "idle" | "running" | "done" | "error";

export interface StudioNodeData extends Record<string, unknown> {
  kind: StudioNodeKind;
  title: string;
  prompt: string;
  aspectRatio?: string;
  durationSecs?: number;
  candidateCount?: number;
  imageDataUrl?: string;
  imageName?: string;
  providerId?: string;
  accountUuid?: string;
  status: StudioRunStatus;
  output?: string;
  error?: string;
  updatedAt?: number;
}

export type StudioFlowNode = Node<StudioNodeData>;
export type StudioFlowEdge = Edge;

export interface StudioProject {
  id: string;
  name: string;
  updatedAt: number;
  nodes: StudioFlowNode[];
  edges: StudioFlowEdge[];
}

export interface StudioStore {
  activeProjectId: string;
  projects: StudioProject[];
}

export interface StudioNodeMeta {
  kind: StudioNodeKind;
  label: string;
  badge: string;
  accent: string;
  defaultTitle: string;
  defaultPrompt: string;
}

export const STUDIO_NODE_META: Record<StudioNodeKind, StudioNodeMeta> = {
  text: {
    kind: "text",
    label: "文本",
    badge: "TEXT",
    accent: "#38bdf8",
    defaultTitle: "文本 / 提示词",
    defaultPrompt: "",
  },
  asset: {
    kind: "asset",
    label: "素材",
    badge: "ASSET",
    accent: "#a78bfa",
    defaultTitle: "参考图片 / 素材",
    defaultPrompt: "",
  },
  ai_write: {
    kind: "ai_write",
    label: "AI 写作",
    badge: "WRITE",
    accent: "#34d399",
    defaultTitle: "AI 写作 / 脚本",
    defaultPrompt: "基于输入内容，润色并扩展成清晰、有画面感的分镜提示词。",
  },
  ai_image: {
    kind: "ai_image",
    label: "AI 生图",
    badge: "IMAGE",
    accent: "#f59e0b",
    defaultTitle: "AI 生图",
    defaultPrompt: "电影级光影，构图干净，细节丰富",
  },
  ai_video: {
    kind: "ai_video",
    label: "AI 生视频",
    badge: "VIDEO",
    accent: "#f43f5e",
    defaultTitle: "AI 生视频",
    defaultPrompt: "镜头缓慢推进，画面自然生动，保持主体一致",
  },
  export: {
    kind: "export",
    label: "导出",
    badge: "EXPORT",
    accent: "#64748b",
    defaultTitle: "汇总导出",
    defaultPrompt: "",
  },
};

export const STUDIO_NODE_ORDER: StudioNodeKind[] = [
  "text",
  "asset",
  "ai_write",
  "ai_image",
  "ai_video",
  "export",
];

export const STUDIO_STORAGE_KEY = "diehao_open_studio_v1";

export function makeStudioId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultProject(name = "示例工作流：文生图 → 图生视频"): StudioProject {
  const now = Date.now();
  return {
    id: makeStudioId("proj"),
    name,
    updatedAt: now,
    nodes: [
      {
        id: "n_prompt",
        type: "studioNode",
        position: { x: 40, y: 140 },
        data: {
          kind: "text",
          title: "创意主题",
          prompt: "一只戴着复古墨镜的橘猫在雨夜东京霓虹街头喝咖啡",
          status: "idle",
        },
      },
      {
        id: "n_write",
        type: "studioNode",
        position: { x: 340, y: 140 },
        data: {
          kind: "ai_write",
          title: "分镜提示词扩写",
          prompt: "请将主题扩写为一段适合生图与视频生成的中文+英文提示词：\n{{input}}",
          status: "idle",
        },
      },
      {
        id: "n_image",
        type: "studioNode",
        position: { x: 640, y: 60 },
        data: {
          kind: "ai_image",
          title: "关键帧生图",
          prompt: "{{input}}\n要求：电影质感、浅景深、雨滴反光",
          aspectRatio: "16:9",
          candidateCount: 1,
          status: "idle",
        },
      },
      {
        id: "n_video",
        type: "studioNode",
        position: { x: 940, y: 140 },
        data: {
          kind: "ai_video",
          title: "图生视频",
          prompt: "{{input}}\n运镜：镜头缓慢推进，霓虹灯光微微闪烁",
          aspectRatio: "16:9",
          durationSecs: 10,
          status: "idle",
        },
      },
      {
        id: "n_export",
        type: "studioNode",
        position: { x: 1240, y: 140 },
        data: {
          kind: "export",
          title: "结果汇总导出",
          prompt: "",
          status: "idle",
        },
      },
    ],
    edges: [
      { id: "e_1", source: "n_prompt", target: "n_write" },
      { id: "e_2", source: "n_write", target: "n_image" },
      { id: "e_3", source: "n_write", target: "n_video" },
      { id: "e_4", source: "n_image", target: "n_video" },
      { id: "e_5", source: "n_video", target: "n_export" },
    ],
  };
}

export function loadStudioStore(): StudioStore {
  try {
    const raw = localStorage.getItem(STUDIO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudioStore>;
      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const activeId =
          parsed.activeProjectId &&
          parsed.projects.some((p) => p.id === parsed.activeProjectId)
            ? parsed.activeProjectId
            : parsed.projects[0].id;
        return { activeProjectId: activeId, projects: parsed.projects };
      }
    }
  } catch {
    // 损坏或无权限时回退到默认模板
  }
  const starter = createDefaultProject();
  return { activeProjectId: starter.id, projects: [starter] };
}

export function saveStudioStore(store: StudioStore): void {
  try {
    localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // localStorage 满时静默忽略，避免崩溃
  }
}
