import React from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DesktopExtension, DesktopExtensionContext } from "../index";
import { StudioWorkbench } from "./StudioWorkbench";
import {
  loadStudioStore,
  saveStudioStore,
  type StudioStore,
  type StudioWorkbenchSection,
} from "./studioTypes";

let store: StudioStore = loadStudioStore();
let reactRoot: Root | null = null;
let mountedContainer: HTMLElement | null = null;
// Why: 宿主 rerenderPreservingScroll() 会重建挂载容器 DOM；把当前子栏与正在编辑的项目提升到模块级，避免重挂载时跳回首页。
let currentSection: StudioWorkbenchSection = "apps";
let currentEditingProjectId: string | null = null;

function renderWorkbench(ctx: DesktopExtensionContext): void {
  const container = document.getElementById("diehao-open-studio-mount");
  if (!container) return;
  if (mountedContainer !== container) {
    if (reactRoot) {
      reactRoot.unmount();
    }
    reactRoot = createRoot(container);
    mountedContainer = container;
  }
  reactRoot!.render(
    React.createElement(StudioWorkbench, {
      initialStore: store,
      initialSection: currentSection,
      initialEditingProjectId: currentEditingProjectId,
      accounts: ctx.snapshot.accounts ?? [],
      onStoreChange: (next) => {
        store = next;
        saveStudioStore(store);
      },
      onSectionChange: (nextSection) => {
        currentSection = nextSection;
      },
      onEditingProjectChange: (nextProjectId) => {
        currentEditingProjectId = nextProjectId;
      },
      onJumpToChats: () => {
        ctx.setActiveTab("chats");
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
      label: () => "创作工作台",
      searchPlaceholder: () => "搜索画布项目...",
      plusTitle: () => "打开创作工作台",
      hidesNativeWebview: true,
      fullWidthStage: true,
      onDeselect: () => {
        if (reactRoot) {
          reactRoot.unmount();
          reactRoot = null;
          mountedContainer = null;
        }
      },
      onPlusClick: () => {},
      renderList: () => "",
      renderStage: () => `<div id="diehao-open-studio-mount"></div>`,
    },
  ],
  bindEvents: (ctx) => {
    if (ctx.activeTab !== "studio") return;
    renderWorkbench(ctx);
  },
};

export default openStudioExtension;
