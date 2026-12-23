import type { Edge, Node } from "@xyflow/react";

export type StudioNodeKind =
  | "text"
  | "asset"
  | "ai_write"
  | "ai_image"
  | "ai_video"
  | "export";

export type StudioRunStatus = "idle" | "running" | "done" | "error";

export type StudioTemplateId =
  | "blank"
  | "short_film"
  | "img2vid"
  | "vertical_30s";

export type StudioWorkbenchSection =
  | "apps"
  | "projects"
  | "capabilities"
  | "assets"
  | "tasks";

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
  version: number;
  updatedAt: number;
  nodes: StudioFlowNode[];
  edges: StudioFlowEdge[];
}

export interface StudioCapability {
  id: string;
  name: string;
  kind: "ai_write" | "ai_image" | "ai_video";
  providerId: string;
  accountUuid: string;
  accountLabel: string;
  aspectRatio?: string;
  durationSecs?: number;
  createdAt: number;
}

export interface StudioAsset {
  id: string;
  name: string;
  kind: "image" | "text";
  dataUrl?: string;
  text?: string;
  createdAt: number;
}

export interface StudioTaskRecord {
  id: string;
  projectId: string;
  projectName: string;
  nodeTitle: string;
  status: "done" | "error";
  summary: string;
  createdAt: number;
  durationMs: number;
}

export interface StudioStore {
  activeProjectId: string;
  projects: StudioProject[];
  capabilities: StudioCapability[];
  assets: StudioAsset[];
  tasks: StudioTaskRecord[];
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
    accent: "#0284c7",
    defaultTitle: "文本 / 提示词",
    defaultPrompt: "",
  },
  asset: {
    kind: "asset",
    label: "素材",
    badge: "ASSET",
    accent: "#7c3aed",
    defaultTitle: "参考图片 / 素材",
    defaultPrompt: "",
  },
  ai_write: {
    kind: "ai_write",
    label: "AI 写作",
    badge: "WRITE",
    accent: "#059669",
    defaultTitle: "AI 写作 / 脚本",
    defaultPrompt: "基于输入内容，润色并扩展成清晰、有画面感的分镜提示词。",
  },
  ai_image: {
    kind: "ai_image",
    label: "AI 生图",
    badge: "IMAGE",
    accent: "#d97706",
    defaultTitle: "AI 生图",
    defaultPrompt: "电影级光影，构图干净，细节丰富",
  },
  ai_video: {
    kind: "ai_video",
    label: "AI 生视频",
    badge: "VIDEO",
    accent: "#e11d48",
    defaultTitle: "AI 生视频",
    defaultPrompt: "镜头缓慢推进，画面自然生动，保持主体一致",
  },
  export: {
    kind: "export",
    label: "导出",
    badge: "EXPORT",
    accent: "#475569",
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

function formatShortStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatProjectTime(ms: number): string {
  return formatShortStamp(ms);
}

export function createProjectFromTemplate(
  template: StudioTemplateId,
  customName?: string
): StudioProject {
  const now = Date.now();
  const stamp = formatShortStamp(now);

  if (template === "blank") {
    return {
      id: makeStudioId("proj"),
      name: customName || `空白画布 ${stamp}`,
      version: 1,
      updatedAt: now,
      nodes: [
        {
          id: makeStudioId("n"),
          type: "studioNode",
          position: { x: 160, y: 180 },
          data: {
            kind: "text",
            title: "初始提示词",
            prompt: "",
            status: "idle",
          },
        },
      ],
      edges: [],
    };
  }

  if (template === "img2vid") {
    return {
      id: makeStudioId("proj"),
      name: customName || `图生视频工作流 ${stamp}`,
      version: 1,
      updatedAt: now,
      nodes: [
        {
          id: "n_asset",
          type: "studioNode",
          position: { x: 60, y: 160 },
          data: {
            kind: "asset",
            title: "参考图片",
            prompt: "上传主体清晰的高清参考图",
            status: "idle",
          },
        },
        {
          id: "n_write",
          type: "studioNode",
          position: { x: 360, y: 160 },
          data: {
            kind: "ai_write",
            title: "运镜提示词优化",
            prompt: "根据参考图主题生成自然流畅的图生视频运镜提示词：\n{{input}}",
            status: "idle",
          },
        },
        {
          id: "n_video",
          type: "studioNode",
          position: { x: 660, y: 160 },
          data: {
            kind: "ai_video",
            title: "图生视频",
            prompt: "{{input}}\n镜头缓慢推进，光影自然变化",
            aspectRatio: "16:9",
            durationSecs: 10,
            status: "idle",
          },
        },
        {
          id: "n_export",
          type: "studioNode",
          position: { x: 960, y: 160 },
          data: {
            kind: "export",
            title: "导出结果",
            prompt: "",
            status: "idle",
          },
        },
      ],
      edges: [
        { id: "e_1", source: "n_asset", target: "n_write" },
        { id: "e_2", source: "n_write", target: "n_video" },
        { id: "e_3", source: "n_asset", target: "n_video" },
        { id: "e_4", source: "n_video", target: "n_export" },
      ],
    };
  }

  if (template === "vertical_30s") {
    return {
      id: makeStudioId("proj"),
      name: customName || `30s 竖屏多镜头 ${stamp}`,
      version: 1,
      updatedAt: now,
      nodes: [
        {
          id: "n_topic",
          type: "studioNode",
          position: { x: 40, y: 200 },
          data: {
            kind: "text",
            title: "短视频主题",
            prompt: "一杯冰美式从研磨到倒满冰块的 30 秒沉浸式治愈短片",
            status: "idle",
          },
        },
        {
          id: "n_script",
          type: "studioNode",
          position: { x: 320, y: 200 },
          data: {
            kind: "ai_write",
            title: "三镜头脚本拆解",
            prompt: "将主题拆成 3 个各 10 秒的 9:16 竖屏镜头描述：\n{{input}}",
            status: "idle",
          },
        },
        {
          id: "n_shot1",
          type: "studioNode",
          position: { x: 620, y: 40 },
          data: {
            kind: "ai_video",
            title: "镜头 1（0~10s）",
            prompt: "{{input}}\n特写：开场强钩子画面",
            aspectRatio: "9:16",
            durationSecs: 10,
            status: "idle",
          },
        },
        {
          id: "n_shot2",
          type: "studioNode",
          position: { x: 620, y: 200 },
          data: {
            kind: "ai_video",
            title: "镜头 2（10~20s）",
            prompt: "{{input}}\n中景：核心过程展示",
            aspectRatio: "9:16",
            durationSecs: 10,
            status: "idle",
          },
        },
        {
          id: "n_shot3",
          type: "studioNode",
          position: { x: 620, y: 360 },
          data: {
            kind: "ai_video",
            title: "镜头 3（20~30s）",
            prompt: "{{input}}\n结尾：成品定格与氛围收尾",
            aspectRatio: "9:16",
            durationSecs: 10,
            status: "idle",
          },
        },
        {
          id: "n_export",
          type: "studioNode",
          position: { x: 940, y: 200 },
          data: {
            kind: "export",
            title: "分镜总表导出",
            prompt: "",
            status: "idle",
          },
        },
      ],
      edges: [
        { id: "e_1", source: "n_topic", target: "n_script" },
        { id: "e_2", source: "n_script", target: "n_shot1" },
        { id: "e_3", source: "n_script", target: "n_shot2" },
        { id: "e_4", source: "n_script", target: "n_shot3" },
        { id: "e_5", source: "n_shot1", target: "n_export" },
        { id: "e_6", source: "n_shot2", target: "n_export" },
        { id: "e_7", source: "n_shot3", target: "n_export" },
      ],
    };
  }

  // short_film
  return {
    id: makeStudioId("proj"),
    name: customName || `短片工作流 ${stamp}`,
    version: 1,
    updatedAt: now,
    nodes: [
      {
        id: "n_prompt",
        type: "studioNode",
        position: { x: 40, y: 150 },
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
        position: { x: 330, y: 150 },
        data: {
          kind: "ai_write",
          title: "分镜提示词扩写",
          prompt: "请将主题扩写为适合生图与视频生成的分镜提示词：\n{{input}}",
          status: "idle",
        },
      },
      {
        id: "n_image",
        type: "studioNode",
        position: { x: 620, y: 50 },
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
        id: "n_voice",
        type: "studioNode",
        position: { x: 620, y: 260 },
        data: {
          kind: "ai_write",
          title: "旁白字幕文案",
          prompt: "为这段短片写 3 句有画面感的中文旁白：\n{{input}}",
          status: "idle",
        },
      },
      {
        id: "n_video",
        type: "studioNode",
        position: { x: 920, y: 150 },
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
        position: { x: 1220, y: 150 },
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
      { id: "e_3", source: "n_write", target: "n_voice" },
      { id: "e_4", source: "n_image", target: "n_video" },
      { id: "e_5", source: "n_video", target: "n_export" },
      { id: "e_6", source: "n_voice", target: "n_export" },
    ],
  };
}

export function createDefaultProject(name?: string): StudioProject {
  return createProjectFromTemplate("short_film", name);
}

export function loadStudioStore(): StudioStore {
  try {
    const raw = localStorage.getItem(STUDIO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudioStore>;
      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const projects: StudioProject[] = parsed.projects.map((p) => ({
          ...p,
          version: typeof p.version === "number" && p.version >= 1 ? p.version : 1,
          updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : Date.now(),
        }));
        const activeId =
          parsed.activeProjectId && projects.some((p) => p.id === parsed.activeProjectId)
            ? parsed.activeProjectId
            : projects[0].id;
        return {
          activeProjectId: activeId,
          projects,
          capabilities: Array.isArray(parsed.capabilities) ? parsed.capabilities : [],
          assets: Array.isArray(parsed.assets) ? parsed.assets : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        };
      }
    }
  } catch {
    // 损坏或无权限时回退到默认模板
  }
  const starter = createProjectFromTemplate("short_film", "示例短片工作流");
  return {
    activeProjectId: starter.id,
    projects: [starter],
    capabilities: [],
    assets: [],
    tasks: [],
  };
}

export function saveStudioStore(store: StudioStore): void {
  try {
    localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // localStorage 满时静默忽略，避免崩溃
  }
}
