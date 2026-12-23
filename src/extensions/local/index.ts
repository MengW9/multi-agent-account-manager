import React from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DesktopExtension, DesktopExtensionContext } from "../index";
import { StudioCanvas } from "./StudioCanvas";
import {
  createDefaultProject,
  loadStudioStore,
  saveStudioStore,
  type StudioProject,
  type StudioStore,
} from "./studioTypes";

let store: StudioStore = loadStudioStore();
let reactRoot: Root | null = null;
let mountedContainer: HTMLElement | null = null;

function getActiveProject(): StudioProject {
  const found = store.projects.find((p) => p.id === store.activeProjectId);
  if (found) return found;
  const fallback = createDefaultProject();
  store = { activeProjectId: fallback.id, projects: [fallback] };
  saveStudioStore(store);
  return fallback;
}

function renderReactCanvas(ctx: DesktopExtensionContext): void {
  const container = document.getElementById("diehao-open-studio-mount");
  if (!container) return;
  if (mountedContainer !== container) {
    if (reactRoot) {
      reactRoot.unmount();
    }
    reactRoot = createRoot(container);
    mountedContainer = container;
  }
  const active = getActiveProject();
  reactRoot!.render(
    React.createElement(StudioCanvas, {
      project: active,
      accounts: ctx.snapshot.accounts ?? [],
      onProjectChange: (next) => {
        store = {
          ...store,
          projects: store.projects.map((p) => (p.id === next.id ? next : p)),
        };
        saveStudioStore(store);
      },
      onNotify: (msg) => ctx.showToast(msg),
      onImportProjectJson: (proj) => {
        store = {
          activeProjectId: proj.id,
          projects: [proj, ...store.projects],
        };
        saveStudioStore(store);
        ctx.rerender();
      },
    })
  );
}

const openStudioExtension: DesktopExtension = {
  id: "open-studio",
  isPro: false,
  desktopTabs: [
    {
      id: "studio",
      label: () => "画布",
      searchPlaceholder: () => "搜索画布项目...",
      plusTitle: () => "新建画布项目",
      hidesNativeWebview: true,
      fullWidthStage: true,
      onDeselect: () => {
        if (reactRoot) {
          reactRoot.unmount();
          reactRoot = null;
          mountedContainer = null;
        }
      },
      onPlusClick: (ctx) => {
        const nextProj = createDefaultProject(`新画布 ${store.projects.length + 1}`);
        store = {
          activeProjectId: nextProj.id,
          projects: [nextProj, ...store.projects],
        };
        saveStudioStore(store);
        ctx.showToast(`已创建「${nextProj.name}」`);
        ctx.rerender();
      },
      renderList: (ctx) => {
        const q = (ctx.searchQuery ?? "").trim().toLowerCase();
        const items = store.projects.filter(
          (p) => !q || p.name.toLowerCase().includes(q)
        );
        if (items.length === 0) {
          return `<div style="padding:12px;font-size:12px;color:#94a3b8;">暂无匹配画布项目</div>`;
        }
        return items
          .map((p) => {
            const active = p.id === store.activeProjectId;
            return `
              <div class="diehao-studio-list-item ${active ? "active" : ""}" data-studio-proj-id="${ctx.escapeHtml(p.id)}">
                <span class="diehao-studio-list-name" title="${ctx.escapeHtml(p.name)}">${ctx.escapeHtml(p.name)}</span>
                <span class="diehao-studio-list-count">${p.nodes.length}</span>
                <button class="diehao-studio-list-del" type="button" data-studio-del-id="${ctx.escapeHtml(p.id)}" title="删除项目">×</button>
              </div>
            `;
          })
          .join("");
      },
      renderStage: () =>
        `<div id="diehao-open-studio-mount" style="width:100%;height:100%;"></div>`,
    },
  ],
  bindEvents: (ctx) => {
    if (ctx.activeTab !== "studio") return;

    document.querySelectorAll<HTMLElement>("[data-studio-proj-id]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        const target = ev.target as HTMLElement | null;
        if (target?.closest("[data-studio-del-id]")) return;
        const id = el.dataset.studioProjId;
        if (!id || id === store.activeProjectId) return;
        store = { ...store, activeProjectId: id };
        saveStudioStore(store);
        ctx.rerender();
      });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-studio-del-id]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const id = btn.dataset.studioDelId;
        if (!id) return;
        if (store.projects.length <= 1) {
          ctx.showToast("至少保留一个画布项目");
          return;
        }
        const remaining = store.projects.filter((p) => p.id !== id);
        store = {
          activeProjectId:
            store.activeProjectId === id ? remaining[0].id : store.activeProjectId,
          projects: remaining,
        };
        saveStudioStore(store);
        ctx.rerender();
      });
    });

    renderReactCanvas(ctx);
  },
};

export default openStudioExtension;
