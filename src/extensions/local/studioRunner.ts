import { invoke } from "@tauri-apps/api/core";
import type { ManagerSnapshot } from "../../types";
import type { StudioFlowEdge, StudioFlowNode } from "./studioTypes";

function extractLatestAssistantReply(
  snap: ManagerSnapshot,
  providerId: string,
  accountUuid: string
): string | null {
  const chat = (snap.cueDirectChats ?? []).find(
    (c) =>
      (c.providerId ?? "cue") === providerId && c.accountUuid === accountUuid
  );
  if (!chat || !Array.isArray(chat.messages)) return null;
  for (let i = chat.messages.length - 1; i >= 0; i -= 1) {
    const msg = chat.messages[i];
    if (msg.role === "assistant" && typeof msg.content === "string" && msg.content.trim()) {
      return msg.content.trim();
    }
  }
  return null;
}

function collectUpstreamInputs(
  nodeId: string,
  nodes: StudioFlowNode[],
  edges: StudioFlowEdge[],
  outputs: Map<string, string>
): string[] {
  const upstreamIds = edges
    .filter((e) => e.target === nodeId)
    .map((e) => e.source);
  const parts: string[] = [];
  for (const srcId of upstreamIds) {
    const srcNode = nodes.find((n) => n.id === srcId);
    const val = outputs.get(srcId) ?? srcNode?.data.output ?? srcNode?.data.prompt ?? "";
    const trimmed = String(val || "").trim();
    if (trimmed) {
      parts.push(srcNode ? `[${srcNode.data.title}]\n${trimmed}` : trimmed);
    }
  }
  return parts;
}

function composePrompt(node: StudioFlowNode, upstreamParts: string[]): string {
  const combinedInput = upstreamParts.join("\n\n");
  const basePrompt = (node.data.prompt ?? "").trim();
  let prompt = basePrompt;
  if (prompt.includes("{{input}}")) {
    prompt = prompt.replaceAll("{{input}}", combinedInput);
  } else if (combinedInput) {
    prompt = prompt ? `${prompt}\n\n${combinedInput}` : combinedInput;
  }

  const hints: string[] = [];
  if (node.data.kind === "ai_image") {
    if (node.data.aspectRatio) hints.push(`画面比例：${node.data.aspectRatio}`);
    if (node.data.candidateCount && node.data.candidateCount > 1) {
      hints.push(`生成张数：${node.data.candidateCount}`);
    }
  } else if (node.data.kind === "ai_video") {
    if (node.data.durationSecs) hints.push(`目标时长：${node.data.durationSecs} 秒`);
    if (node.data.aspectRatio) hints.push(`画面比例：${node.data.aspectRatio}`);
  }
  if (hints.length > 0) {
    prompt = `${prompt}\n\n（${hints.join("，")}）`;
  }
  return prompt.trim();
}

export async function runSingleStudioNode(
  node: StudioFlowNode,
  nodes: StudioFlowNode[],
  edges: StudioFlowEdge[],
  outputs: Map<string, string>
): Promise<string> {
  const upstreamParts = collectUpstreamInputs(node.id, nodes, edges, outputs);

  if (node.data.kind === "text") {
    return (node.data.prompt ?? "").trim() || upstreamParts.join("\n\n");
  }

  if (node.data.kind === "asset") {
    if (node.data.imageName) {
      return `参考素材：${node.data.imageName}${node.data.prompt ? `\n${node.data.prompt}` : ""}`;
    }
    return (node.data.prompt ?? "").trim() || "（未选择参考图片）";
  }

  if (node.data.kind === "export") {
    const sections = upstreamParts.length > 0 ? upstreamParts.join("\n\n---\n\n") : "暂无上游输出内容";
    return `# ${node.data.title}\n\n${sections}`;
  }

  const finalPrompt = composePrompt(node, upstreamParts);
  if (!finalPrompt) {
    throw new Error("节点提示词为空，且无上游输入。");
  }

  const providerId = node.data.providerId?.trim();
  const accountUuid = node.data.accountUuid?.trim();
  if (!providerId || !accountUuid) {
    throw new Error("请先在右侧属性栏为该 AI 节点绑定一个已登录账号。");
  }

  // Why: 复用开源宿主已有的 send_direct_message 命令，不引入闭源后端逻辑或额外凭据传输。
  const nextSnap = await invoke<ManagerSnapshot>("send_direct_message", {
    providerId,
    uuid: accountUuid,
    content: finalPrompt,
    attachments: null,
  });

  const reply = extractLatestAssistantReply(nextSnap, providerId, accountUuid);
  return reply ?? `已向 ${providerId} 账号发送指令，请切回对应对话查看回复。\n\n发送内容：\n${finalPrompt}`;
}
