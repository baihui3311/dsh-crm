// DSH client 半区：ModuleLoader 形态（对齐 dsh-plugin-aipp/mold/erp 同款实证）。
// 侧栏注册「M10 CRM」图标；main 面板以同源 iframe 承载 server 伺服的完整 SPA。
// PANEL_ID 与侧栏 id / main key 同值。
window.__ModuleLoader__.load({
	id: "dsh-plugin-m10-crm",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const react = require("react");
		const NS = "dsh-plugin-m10-crm";
		const PANEL_ID = "m10-crm.main";
		const PANEL_KEY = "m10-crm";            // main slot 的 key（宿主按此 dispatch）
		// 同源基址：宿主 webServer 的 prefix 注册；默认 /m10-crm/，可被宿主页面覆盖
		const BASE = (window.__M10_CRM_BASE__ || "/m10-crm/");
		const inject = ["slots"];

		function PanelIcon() {
			return react.createElement("svg", { width: 18, height: 18, viewBox: "0 0 24 24", "aria-hidden": true },
				react.createElement("circle", { cx: 9, cy: 8, r: 3.2, fill: "none", stroke: "currentColor", "stroke-width": 1.8 }),
				react.createElement("path", { d: "M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round" }),
				react.createElement("circle", { cx: 17, cy: 9.5, r: 2.4, fill: "none", stroke: "currentColor", "stroke-width": 1.8 }),
				react.createElement("path", { d: "M15.5 14.3c2.4-.5 4.5.8 5 3.4", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round" }));
		}

		// 主面板：同源 iframe（引擎随宿主进程，零外部服务；mold/erp/aipp 同款形态）
		function CrmFrame() {
			return react.createElement("iframe", {
				src: BASE,
				title: "M10 CRM",
				style: { border: "0", width: "100%", height: "100%", display: "block", background: "#f5f6f7" }
			});
		}

		function apply(ctx) {
			// 侧栏全局面板图标
			ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
				name: "sidebar.panellist",
				id: PANEL_KEY,
				order: 55,
				label: () => "M10 CRM",
				locale: NS
			}, PanelIcon));
			// 中央面板（keyed：宿主按面板 id dispatch）
			try {
				ctx.slots.inject("main", () => {
					ctx.slots.register({
						name: "main",
						key: PANEL_KEY,
						locale: NS
					}, CrmFrame);
					return () => {};
				});
			} catch (e) { console.error("[dsh-plugin-m10-crm] inject main failed:", e); }
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.name = "dsh-plugin-m10-crm";
		return module.exports;
	}
});
