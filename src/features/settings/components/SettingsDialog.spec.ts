import { ref } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";

const isMobileLayout = ref(false);
const tabsContextKey = Symbol("settings-tabs");

const message = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock("naive-ui", async () => {
  const { computed, defineComponent, h, inject, provide, ref: vueRef, toRef } = await import("vue");
  const slotStub = (name: string) =>
    defineComponent({
      name,
      setup(_, { slots }) {
        return () => h("div", { "data-test": name }, slots.default?.());
      },
    });

  const NTabPane = defineComponent({
    name: "NTabPaneStub",
    props: {
      name: { type: String, required: true },
      tab: { type: String, default: "" },
      displayDirective: { type: String, default: "if" },
    },
    setup(props, { slots }) {
      const context = inject<any>(tabsContextKey);
      if (!context) throw new Error("NTabPane must be nested in NTabs");
      const isActive = computed(() => context.value.value === props.name);
      const shouldRender = computed(() => isActive.value || context.rendered.value.has(props.name));

      return () => {
        if (isActive.value) {
          context.rendered.value.add(props.name);
        }
        if (!shouldRender.value) return null;
        return h(
          "div",
          {
            "data-test": "n-tab-pane",
            "data-pane": props.name,
            style: { display: isActive.value ? "" : "none" },
          },
          slots.default?.(),
        );
      };
    },
  });

  const NTabs = defineComponent({
    name: "NTabsStub",
    inheritAttrs: false,
    props: {
      value: { type: String, default: "" },
      type: { type: String, default: "bar" },
      placement: { type: String, default: "top" },
    },
    emits: ["update:value"],
    setup(props, { attrs, emit, slots }) {
      const rendered = vueRef(new Set<string>());
      const value = toRef(props, "value");
      provide(tabsContextKey, { value, rendered });

      return () => {
        const panes = (slots.default?.() ?? []).filter((vnode) => typeof vnode.type === "object");
        return h("div", { ...attrs, "data-test": "n-tabs", "data-tabs-type": props.type, "data-tabs-placement": props.placement }, [
          h(
            "div",
            { "data-test": "n-tabs-nav" },
            panes.map((pane) =>
              h(
                "button",
                {
                  type: "button",
                  "data-tab": pane.props?.name,
                  "aria-selected": String(pane.props?.name === props.value),
                  onClick: () => emit("update:value", pane.props?.name),
                },
                pane.props?.tab,
              ),
            ),
          ),
          h("div", { "data-test": "n-tabs-content" }, slots.default?.()),
        ]);
      };
    },
  });

  return {
    NAlert: slotStub("n-alert"),
    NButton: defineComponent({
      name: "NButtonStub",
      props: {
        disabled: { type: Boolean, default: false },
        loading: { type: Boolean, default: false },
      },
      emits: ["click"],
      setup(props, { emit, slots, attrs }) {
        return () =>
          h(
            "button",
            {
              ...attrs,
              disabled: props.disabled,
              onClick: (event: MouseEvent) => {
                if (!props.disabled) emit("click", event);
              },
            },
            slots.default?.(),
          );
      },
    }),
    NForm: slotStub("n-form"),
    NFormItem: defineComponent({
      name: "NFormItemStub",
      props: {
        label: {
          type: String,
          default: "",
        },
      },
      setup(props, { slots }) {
        return () => h("div", { "data-test": "n-form-item" }, [props.label, slots.default?.()]);
      },
    }),
    NInput: slotStub("n-input"),
    NInputNumber: defineComponent({
      name: "NInputNumberStub",
      inheritAttrs: false,
      props: {
        min: { type: Number, default: undefined },
        max: { type: Number, default: undefined },
        step: { type: Number, default: undefined },
        value: { type: Number, default: undefined },
      },
      setup(props, { slots }) {
        return () =>
          h(
            "div",
            {
              "data-test": "n-input-number",
              "data-min": props.min === undefined ? undefined : String(props.min),
              "data-max": props.max === undefined ? undefined : String(props.max),
              "data-step": props.step === undefined ? undefined : String(props.step),
            },
            slots.default?.(),
          );
      },
    }),
    NSelect: defineComponent({
      name: "NSelectStub",
      inheritAttrs: false,
      props: {
        value: { type: [String, Number], default: "" },
        options: { type: Array, default: () => [] },
      },
      emits: ["update:value"],
      setup(props, { attrs, emit }) {
        return () =>
          h(
            "select",
            {
              ...attrs,
              value: props.value,
              onChange: (event: Event) => emit("update:value", (event.target as HTMLSelectElement).value),
            },
            (props.options as Array<{ label: string; value: string | number }>).map((option) =>
              h("option", { value: option.value }, option.label),
            ),
          );
      },
    }),
    NSwitch: defineComponent({
      name: "NSwitchStub",
      props: { value: { type: Boolean, default: false } },
      emits: ["update:value"],
      setup(props, { emit }) {
        return () => h("input", {
          type: "checkbox",
          checked: props.value,
          "data-test": "n-switch",
          onChange: (event: Event) => emit("update:value", (event.target as HTMLInputElement).checked),
        });
      },
    }),
    NTabPane,
    NTabs,
    NSpace: slotStub("n-space"),
    NText: slotStub("n-text"),
    useMessage: () => message,
  };
});

vi.mock("../../../components/ui/AppDialog.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "AppDialogStub",
      props: {
        show: Boolean,
        title: String,
        fixedBody: Boolean,
        contentClass: String,
      },
      emits: ["update:show"],
      setup(props, { emit, slots }) {
        return () =>
          props.show
            ? h("section", { "data-test": "app-dialog", "data-fixed-body": String(props.fixedBody), "data-content-class": props.contentClass }, [
                h("h2", props.title),
                slots.default?.(),
                slots.footer?.(),
                h("button", { "aria-label": "关闭", onClick: () => emit("update:show", false) }, "×"),
              ])
            : null;
      },
    }),
  };
});

vi.mock("../../../components/ui/AppDialogActions.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "AppDialogActionsStub",
      setup(_, { slots }) {
        return () => h("div", { "data-test": "app-dialog-actions" }, slots.default?.());
      },
    }),
  };
});

vi.mock("../../../services/settings", () => ({
  getAppConfig: vi.fn(async () => ({
    defaultDownloadDir: "/downloads",
    maxConcurrentDownloads: 5,
    downloadLimit: 0,
    uploadLimit: 0,
    language: "zh-CN",
    publicIpv6ManagementEnabled: false,
  })),
  saveAppConfig: vi.fn(async (payload) => payload),
  updatePublicIpv6Management: vi.fn(async (enabled) => ({
    defaultDownloadDir: "/downloads",
    maxConcurrentDownloads: 5,
    downloadLimit: 0,
    uploadLimit: 0,
    language: "zh-CN",
    publicIpv6ManagementEnabled: enabled,
  })),
}));

vi.mock("../../../services/storage", () => ({
  getAccessiblePaths: vi.fn(async () => ({ paths: ["/downloads"] })),
  refreshAccessiblePaths: vi.fn(async () => ({ paths: ["/downloads"] })),
}));

vi.mock("../../../services/fnos", () => ({
  fnosHost: {
    getHostKind: vi.fn(async () => "hosted"),
    requestSharedFolderAuthorization: vi.fn(async () => ({ status: "authorized" })),
  },
}));

vi.mock("../../../app/composables/useMobileLayout", () => ({
  useMobileLayout: () => ({ isMobileLayout }),
}));

vi.mock("../../auth/components/WebAuthSettings.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "WebAuthSettingsStub",
      setup: () => () => h("div", { "data-test": "web-auth-settings" }, "Web 管理安全"),
    }),
  };
});

vi.mock("./JsonRpcTokenSettings.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "JsonRpcTokenSettingsStub",
      props: { active: Boolean },
      emits: ["openGuide"],
      setup(_, { emit }) {
        return () =>
          h("div", [
            h("span", "JSON-RPC Token 专用设置"),
            h("button", { "data-test": "open-rpc-guide", onClick: () => emit("openGuide") }, "查看使用指南"),
          ]);
      },
    }),
  };
});

vi.mock("./LanJsonRpcSettings.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "LanJsonRpcSettingsStub",
      props: { active: Boolean },
      emits: ["openGuide"],
      setup(_, { emit }) {
        return () =>
          h("div", [
            h("span", "局域网推送设置"),
            h("button", { "data-test": "open-lan-rpc-guide", onClick: () => emit("openGuide") }, "查看局域网指南"),
          ]);
      },
    }),
  };
});

vi.mock("./ProxySettings.vue", async () => {
  const { defineComponent, h } = await import("vue");
  return {
    default: defineComponent({
      name: "ProxySettingsStub",
      props: { active: Boolean },
      setup: () => () => h("div", { "data-test": "download-proxy-settings" }, "下载代理专用设置"),
    }),
  };
});

import SettingsDialog from "./SettingsDialog.vue";
import { flushPromises, mountWithPinia } from "../../../test/mount";
import { fnosHost } from "../../../services/fnos";
import { refreshAccessiblePaths, getAccessiblePaths } from "../../../services/storage";
import { getAppConfig, saveAppConfig, updatePublicIpv6Management } from "../../../services/settings";
import { language, languagePreference, setHostLanguage, setLanguage } from "../../../i18n";
import { useTaskStore } from "../../tasks/stores/taskStore";

describe("SettingsDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isMobileLayout.value = false;
    setLanguage("zh-CN");
    vi.mocked(fnosHost.getHostKind).mockResolvedValue("hosted");
    vi.mocked(fnosHost.requestSharedFolderAuthorization).mockResolvedValue({ status: "authorized" });
    vi.mocked(refreshAccessiblePaths).mockResolvedValue({ paths: ["/downloads"] });
  });

  it("renders the default section with fixed dialog content and footer actions", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, {
      props: {
        show: true,
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain("设置");
    expect(wrapper.text()).toContain("默认下载目录");
    expect(wrapper.get('[data-test="app-dialog"]').attributes("data-fixed-body")).toBe("true");
    expect(wrapper.get('[data-test="app-dialog"]').attributes("data-content-class")).toBe("settings-dialog-content");
    expect(wrapper.get(".settings-sections-tabs").attributes("data-tabs-type")).toBe("line");
    expect(wrapper.get('[data-pane="preferences"]').isVisible()).toBe(true);
    expect(wrapper.find('[data-test="download-proxy-settings"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("保存");
    expect(wrapper.get('[data-test="app-dialog-actions"]').text()).toContain("保存");
  });

  it("splits downloads and interface into authorization, interface, and download configuration tabs", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    expect(wrapper.get(".settings-preferences-tabs").attributes("data-tabs-type")).toBe("line");
    expect(wrapper.get(".settings-preferences-tabs").attributes("data-tabs-placement")).toBe("left");
    expect(wrapper.get('.settings-preferences-tabs [data-pane="authorization"]').isVisible()).toBe(true);
    expect(wrapper.find('.settings-preferences-tabs [data-pane="interface"]').exists()).toBe(false);
    expect(wrapper.find('.settings-preferences-tabs [data-pane="download"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("后台驻留");

    await selectPreferenceSection(wrapper, "界面配置");
    expect(wrapper.get('.settings-preferences-tabs [data-pane="interface"]').isVisible()).toBe(true);
    expect(preferenceTab(wrapper, "界面配置").attributes("aria-selected")).toBe("true");
    expect(wrapper.text()).toContain("界面语言");

    await selectPreferenceSection(wrapper, "下载配置");
    expect(wrapper.get('.settings-preferences-tabs [data-pane="download"]').isVisible()).toBe(true);
    expect(preferenceTab(wrapper, "下载配置").attributes("aria-selected")).toBe("true");
    expect(wrapper.text()).toContain("最大并发下载数");

    await wrapper.setProps({ show: false });
    await wrapper.setProps({ show: true });
    await flushPromises();

    expect(preferenceTab(wrapper, "文件夹授权").attributes("aria-selected")).toBe("true");
  });

  it("shows download concurrency bounds and a live task and speed summary", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    const taskStore = useTaskStore();
    taskStore.tasks = [
      { status: "active" },
      { status: "pending" },
      { status: "complete" },
    ] as never;
    await flushPromises();
    await selectPreferenceSection(wrapper, "下载配置");

    expect(wrapper.text()).toContain("提高并发数可能提升多文件下载速度");
    expect(wrapper.get('[data-test="download-settings-summary"]').text()).toContain("进行中 1 个，排队 1 个，最大并发 5 个");
    expect(wrapper.get('[data-test="download-settings-summary"]').text()).toContain("下载限速 不限速，上传限速 不限速");
    expect(wrapper.find('[data-test="n-input-number"]').attributes("data-max")).toBe("128");
  });

  it("uses stable HTTP connection defaults and exposes their bounds", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await selectPreferenceSection(wrapper, "下载配置");

    expect(wrapper.text()).toContain("HTTP 连接上限");
    expect(wrapper.text()).toContain("连接超时");
    expect(wrapper.text()).toContain("最大重试次数");
    const inputs = wrapper.findAll('[data-pane="download"] [data-test="n-input-number"]');
    expect(inputs.map((input) => input.attributes("data-max"))).toEqual([
      "128",
      "64",
      "300",
      "10",
      undefined,
      undefined,
    ]);

    await wrapper.findAll("button").find((button) => button.text() === "保存")!.trigger("click");
    await flushPromises();

    expect(saveAppConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        httpMaxConnections: 1,
        connectTimeout: 60,
        maxTries: 5,
      }),
    );
  });

  it("switches all settings sections and lazily mounts each child", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    await selectMainSection(wrapper, "下载代理");
    expect(wrapper.find('[data-test="download-proxy-settings"]').exists()).toBe(true);
    await selectMainSection(wrapper, "Web 管理安全");
    expect(wrapper.find('[data-test="web-auth-settings"]').exists()).toBe(true);
    await selectMainSection(wrapper, "RPC 访问");
    expect(wrapper.find('[data-test="open-rpc-guide"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="open-lan-rpc-guide"]').exists()).toBe(false);

    await selectRpcSection(wrapper, "局域网入口");
    expect(wrapper.find('[data-test="open-lan-rpc-guide"]').exists()).toBe(true);
    expect(wrapper.find(".settings-rpc-section").exists()).toBe(true);
    expect(wrapper.get(".settings-rpc-tabs").attributes("data-tabs-type")).toBe("line");
    expect(wrapper.get(".settings-rpc-tabs").attributes("data-tabs-placement")).toBe("left");
    await selectMainSection(wrapper, "下载代理");
    await selectMainSection(wrapper, "RPC 访问");
    expect(wrapper.find('[data-test="open-lan-rpc-guide"]').exists()).toBe(true);
  });

  it("uses the mobile section select to control the same panes", async () => {
    isMobileLayout.value = true;
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    const select = wrapper.get(".settings-section-select");
    await select.setValue("rpc");
    await flushPromises();

    expect((select.element as HTMLSelectElement).value).toBe("rpc");
    expect(wrapper.find('[data-test="open-rpc-guide"]').exists()).toBe(true);

    await select.setValue("preferences");
    await flushPromises();
    expect(wrapper.get(".settings-preferences-tabs").attributes("data-tabs-placement")).toBe("top");
  });

  it.each(["下载代理", "RPC 访问"])("only offers closing for the independently saved %s section", async (section) => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    const actions = wrapper.get('[data-test="app-dialog-actions"]');
    expect(actions.findAll("button").map((button) => button.text())).toEqual(["取消", "保存"]);

    await selectMainSection(wrapper, section);
    expect(actions.findAll("button").map((button) => button.text())).toEqual(["关闭"]);
    await actions.get("button").trigger("click");

    expect(saveAppConfig).not.toHaveBeenCalled();
    expect(wrapper.emitted("update:show")).toEqual([[false]]);
  });

  it("keeps public IPv6 management off by default and saves an explicit opt-in with a restart warning", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await selectMainSection(wrapper, "Web 管理安全");

    const toggle = wrapper.get('[data-test="n-switch"]');
    expect((toggle.element as HTMLInputElement).checked).toBe(false);
    expect(wrapper.text()).toContain("公网 IPv6 管理监听");
    expect(wrapper.text()).toContain("互联网用户可能直接访问管理登录页");
    await toggle.setValue(true);
    await wrapper.get('[data-test="save-public-ipv6-management"]').trigger("click");
    await flushPromises();

    expect(updatePublicIpv6Management).toHaveBeenCalledWith(true);
    expect(message.info).toHaveBeenCalledWith("公网 IPv6 管理监听设置已保存，请重启应用后生效。");
  });

  it("previews the selected language immediately and restores it when cancelled", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    await selectPreferenceSection(wrapper, "界面配置");
    await wrapper.get('[data-pane="interface"] select').setValue("en-US");
    await flushPromises();

    expect(language.value).toBe("en-US");
    expect(wrapper.get('[data-test="app-dialog-actions"]').text()).toContain("Cancel");

    await wrapper.get('[data-test="app-dialog-actions"] button').trigger("click");
    expect(language.value).toBe("zh-CN");
  });

  it("keeps save enabled when the backend returns no authorized folders", async () => {
    vi.mocked(getAccessiblePaths).mockResolvedValueOnce({ paths: [] });
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    const saveButton = wrapper.get('[data-test="app-dialog-actions"]').findAll("button").find((button) => button.text() === "保存")!;
    expect((saveButton.element as HTMLButtonElement).disabled).toBe(false);
  });

  it("restores automatic language tracking when a manual preview is cancelled", async () => {
    setHostLanguage("zh-CN");
    vi.mocked(getAppConfig).mockResolvedValueOnce({
      defaultDownloadDir: "/downloads", maxConcurrentDownloads: 5, downloadLimit: 0, uploadLimit: 0, language: "auto",
    });
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await selectPreferenceSection(wrapper, "界面配置");
    expect(wrapper.get('[data-pane="interface"] select').text()).toContain("跟随系统");

    await wrapper.get('[data-pane="interface"] select').setValue("en-US");
    await flushPromises();
    expect(language.value).toBe("en-US");
    await wrapper.get('[data-test="app-dialog-actions"] button').trigger("click");
    expect(languagePreference.value).toBe("auto");
    setHostLanguage("en");
    expect(language.value).toBe("en-US");
    wrapper.unmount();
  });

  it("keeps save disabled for a default folder outside the authorized list", async () => {
    vi.mocked(getAccessiblePaths).mockResolvedValueOnce({ paths: ["/authorized"] });
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    const saveButton = wrapper.get('[data-test="app-dialog-actions"]').findAll("button").find((button) => button.text() === "保存")!;
    expect((saveButton.element as HTMLButtonElement).disabled).toBe(true);
  });

  it("emits close event from dialog and cancel button", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, {
      props: {
        show: true,
      },
    });
    await flushPromises();

    await wrapper.get('button[aria-label="关闭"]').trigger("click");
    await wrapper.findAll("button").find((button) => button.text() === "取消")!.trigger("click");
    await flushPromises();

    expect(wrapper.emitted("update:show")).toEqual([[false], [false]]);
  });

  it("forwards the RPC guide request from token settings", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, {
      props: {
        show: true,
      },
    });
    await flushPromises();

    await selectMainSection(wrapper, "RPC 访问");
    await wrapper.get('[data-test="open-rpc-guide"]').trigger("click");
    await selectRpcSection(wrapper, "局域网入口");
    await wrapper.get('[data-test="open-lan-rpc-guide"]').trigger("click");

    expect(wrapper.emitted("openRpcGuide")).toHaveLength(2);
  });

  it("keeps the footer save action scoped to the regular configuration", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();

    await wrapper.findAll("button").find((button) => button.text() === "保存")!.trigger("click");
    await flushPromises();

    expect(saveAppConfig).toHaveBeenCalledOnce();
    expect(wrapper.emitted("update:show")).toContainEqual([false]);
  });

  it("uses the runtime apply status in save feedback", async () => {
    const cases = [
      ["applied", "success", "设置已保存并即时应用"],
      ["deferred", "info", "设置已保存，将在 Aria2 下次启动时生效"],
      ["failed", "warning", "设置已保存，但未能即时应用，将在 Aria2 下次启动时重试"],
    ] as const;

    for (const [status, method, text] of cases) {
      const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
      await flushPromises();
      vi.mocked(saveAppConfig).mockResolvedValueOnce({
        defaultDownloadDir: "/downloads",
        maxConcurrentDownloads: 5,
        downloadLimit: 0,
        uploadLimit: 0,
        language: "zh-CN",
        runtimeApply: status,
      });

      await wrapper.findAll("button").find((button) => button.text() === "保存")!.trigger("click");
      await flushPromises();

      expect(message[method]).toHaveBeenCalledWith(text);
      wrapper.unmount();
    }
  });

  it("resets navigation to the regular section when reopened", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await selectMainSection(wrapper, "RPC 访问");
    expect(wrapper.find('[data-test="open-rpc-guide"]').exists()).toBe(true);

    await wrapper.setProps({ show: false });
    await wrapper.setProps({ show: true });
    await flushPromises();

    expect(wrapper.find('[data-pane="preferences"]').isVisible()).toBe(true);
    expect(wrapper.find('[data-test="open-rpc-guide"]').exists()).toBe(false);
  });

  it("adds a folder through the host picker and refreshes from the backend", async () => {
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await flushPromises();

    await wrapper.findAll("button").find((button) => button.text() === "添加授权文件夹")!.trigger("click");
    await flushPromises();

    expect(fnosHost.requestSharedFolderAuthorization).toHaveBeenCalledOnce();
    expect(refreshAccessiblePaths).toHaveBeenCalledOnce();
    expect(message.success).toHaveBeenCalledWith("授权已更新，目录列表已刷新。");
  });

  it("does not refresh the backend when the picker is cancelled", async () => {
    vi.mocked(fnosHost.requestSharedFolderAuthorization).mockResolvedValueOnce({ status: "cancelled" });
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await flushPromises();

    await wrapper.findAll("button").find((button) => button.text() === "添加授权文件夹")!.trigger("click");
    await flushPromises();

    expect(refreshAccessiblePaths).not.toHaveBeenCalled();
    expect(message.error).not.toHaveBeenCalled();
  });

  it("shows manual authorization guidance outside fnOS host runtime", async () => {
    vi.mocked(fnosHost.getHostKind).mockResolvedValueOnce("standalone");
    const { wrapper } = mountWithPinia(SettingsDialog, { props: { show: true } });
    await flushPromises();
    await flushPromises();

    expect(wrapper.text()).toContain("当前页面不是支持的 fnOS 宿主");
    expect(wrapper.findAll("button").some((button) => button.text() === "添加授权文件夹")).toBe(false);
    expect(fnosHost.requestSharedFolderAuthorization).not.toHaveBeenCalled();
  });
});

async function selectMainSection(wrapper: any, label: string) {
  await wrapper.get(".settings-sections-tabs").findAll("button").find((button: any) => button.text() === label)!.trigger("click");
  await flushPromises();
}

async function selectRpcSection(wrapper: any, label: string) {
  await wrapper.get(".settings-rpc-tabs").findAll("button").find((button: any) => button.text() === label)!.trigger("click");
  await flushPromises();
}

async function selectPreferenceSection(wrapper: any, label: string) {
  await preferenceTab(wrapper, label).trigger("click");
  await flushPromises();
}

function preferenceTab(wrapper: any, label: string) {
  return wrapper.get(".settings-preferences-tabs").findAll("button").find((button: any) => button.text() === label)!;
}
