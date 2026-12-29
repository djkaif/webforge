export const CSS = `
#webforge-page {
	--wf-primary: #F97316;
	--wf-primary-soft: rgba(249, 115, 22, 0.14);
	--wf-secondary: #C0262B;
	--wf-bg: var(--secondary-color, #1e1e1e);
	--wf-text: var(--primary-text-color, #e8e8e8);
	--wf-muted: var(--secondary-text-color, #9a9a9a);
	--wf-border: var(--border-color, #3a3a3a);
	--wf-input: var(--input-bg, #2a2a2a);
	--wf-ok: #6fcf97;
	--wf-danger: #ff8a8f;
	--wf-warn: #f0b35a;
}
#webforge-page,
#webforge-page * {
	box-sizing: border-box;
}
#webforge-page .webforge-page {
	padding: 14px 14px calc(22px + env(safe-area-inset-bottom, 0px));
	color: var(--wf-text);
	font-size: 14px;
	line-height: 1.45;
	max-width: 680px;
	margin: 0 auto;
	-webkit-tap-highlight-color: transparent;
}
#webforge-page .wf-header {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 16px;
	margin-bottom: 14px;
	border-radius: 16px;
	border: 1px solid rgba(249, 115, 22, 0.28);
	background: linear-gradient(135deg, rgba(249, 115, 22, 0.18), rgba(192, 38, 43, 0.1));
}
#webforge-page .wf-mark {
	flex: 0 0 auto;
	width: 44px;
	height: 44px;
	border-radius: 13px;
	overflow: hidden;
	display: flex;
	align-items: center;
	justify-content: center;
	background: linear-gradient(135deg, var(--wf-primary), var(--wf-secondary));
	box-shadow: 0 4px 12px rgba(192, 38, 43, 0.28);
}
#webforge-page .wf-logo {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: contain;
}
#webforge-page h2 {
	margin: 0;
	font-size: 21px;
	line-height: 1.2;
	letter-spacing: -0.01em;
}
#webforge-page p.wf-sub {
	margin: 3px 0 0;
	color: var(--wf-muted);
	font-size: 12.5px;
	line-height: 1.45;
}
#webforge-page p.wf-sub.wf-spaced {
	margin: 0 0 10px;
}
#webforge-page .wf-card > p.wf-sub:not(.wf-spaced) {
	margin-top: 8px;
}
#webforge-page .wf-folder + .wf-sub {
	margin-top: 8px;
}
#webforge-page .wf-card {
	background: var(--wf-bg);
	border: 1px solid var(--wf-border);
	border-radius: 16px;
	padding: 16px;
	margin-bottom: 12px;
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
#webforge-page .wf-card-head {
	display: flex;
	align-items: center;
	gap: 10px;
	margin-bottom: 12px;
}
#webforge-page .wf-step {
	flex: 0 0 auto;
	width: 24px;
	height: 24px;
	border-radius: 8px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 12px;
	font-weight: 700;
	color: var(--wf-primary);
	background: var(--wf-primary-soft);
	border: 1px solid rgba(249, 115, 22, 0.25);
}
#webforge-page .wf-card h3 {
	margin: 0;
	font-size: 15px;
	font-weight: 700;
	line-height: 1.3;
	color: var(--wf-text);
}
#webforge-page label {
	display: block;
	margin-bottom: 12px;
}
#webforge-page label > span:first-child {
	display: block;
	margin-bottom: 5px;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--wf-muted);
}
#webforge-page .wf-hint {
	display: block;
	margin-top: 5px;
	font-size: 11.5px;
	line-height: 1.4;
	color: var(--wf-muted);
	opacity: 0.88;
}
#webforge-page input[type="text"],
#webforge-page input[type="number"],
#webforge-page input[type="password"],
#webforge-page select {
	width: 100%;
	min-height: 44px;
	padding: 10px 12px;
	border: 1px solid var(--wf-border);
	border-radius: 10px;
	background: var(--wf-input);
	color: var(--wf-text);
	font-family: inherit;
	font-size: 15px;
	line-height: 1.3;
	outline: none;
	transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
#webforge-page input::placeholder {
	color: var(--wf-muted);
	opacity: 0.72;
}
#webforge-page input:focus,
#webforge-page select:focus {
	border-color: var(--wf-primary);
	box-shadow: 0 0 0 3px rgba(249, 115, 22, 0.18);
}
#webforge-page input.wf-invalid,
#webforge-page select.wf-invalid {
	border-color: var(--wf-danger);
	box-shadow: 0 0 0 3px rgba(255, 138, 143, 0.14);
}
#webforge-page .wf-row {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	gap: 10px;
}
#webforge-page .wf-row label {
	margin-bottom: 0;
}
#webforge-page .wf-folder {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto auto;
	align-items: center;
	gap: 8px;
}
#webforge-page .wf-folder-path {
	min-width: 0;
	padding: 10px 12px;
	border: 1px dashed var(--wf-border);
	border-radius: 10px;
	background: var(--wf-input);
	overflow-wrap: anywhere;
	font-size: 12.5px;
	line-height: 1.45;
}
#webforge-page .wf-folder-path.wf-empty {
	color: var(--wf-muted);
	font-style: italic;
}
#webforge-page .wf-folder-path.wf-invalid {
	border-color: var(--wf-danger);
}
#webforge-page .wf-inline {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}
#webforge-page .wf-inline input {
	flex: 1 1 200px;
	min-width: 0;
}
#webforge-page .wf-inline button {
	flex: 0 0 auto;
}
#webforge-page button {
	min-height: 42px;
	padding: 9px 15px;
	border: 1px solid var(--wf-border);
	border-radius: 10px;
	font-family: inherit;
	font-size: 14px;
	font-weight: 600;
	line-height: 1.2;
	cursor: pointer;
	background: var(--wf-input);
	color: var(--wf-text);
	transition: filter 0.15s ease, transform 0.1s ease, border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}
#webforge-page button:not(:disabled):active {
	transform: scale(0.98);
}
#webforge-page button:focus-visible {
	outline: 2px solid var(--wf-primary);
	outline-offset: 2px;
}
#webforge-page button.wf-primary {
	border-color: transparent;
	color: #fff;
	background: linear-gradient(135deg, var(--wf-primary), #ea580c);
	box-shadow: 0 2px 8px rgba(249, 115, 22, 0.25);
}
#webforge-page button.wf-primary:not(:disabled):hover {
	filter: brightness(1.06);
}
#webforge-page button.wf-danger {
	border-color: transparent;
	background: var(--wf-secondary);
	color: #fff;
}
#webforge-page button.wf-ghost {
	background: transparent;
	border-color: var(--wf-border);
	color: var(--wf-text);
}
#webforge-page button.wf-ghost:not(:disabled):hover {
	border-color: var(--wf-primary);
	color: var(--wf-primary);
}
#webforge-page button:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
#webforge-page .wf-actions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}
#webforge-page .wf-github-connected .wf-actions {
	margin-bottom: 10px;
}
#webforge-page .wf-github-connected .wf-actions > button {
	flex: 1 1 0;
}
#webforge-page .wf-github-status {
	margin: 8px 0 10px;
	padding: 9px 12px;
	border: 1px solid var(--wf-border);
	border-radius: 10px;
	background: var(--wf-input);
	font-size: 12.5px;
	line-height: 1.45;
	color: var(--wf-muted);
	overflow-wrap: anywhere;
	display: flex;
	align-items: flex-start;
	gap: 8px;
}
#webforge-page .wf-github-status::before {
	content: "";
	flex: 0 0 auto;
	width: 8px;
	height: 8px;
	margin-top: 4px;
	border-radius: 50%;
	background: var(--wf-muted);
}
#webforge-page .wf-github-status.wf-ok {
	color: var(--wf-ok);
	border-color: rgba(111, 207, 151, 0.35);
	background: rgba(111, 207, 151, 0.08);
}
#webforge-page .wf-github-status.wf-ok::before {
	background: var(--wf-ok);
}
#webforge-page .wf-repo-selected {
	margin: 8px 0 0;
	font-size: 12.5px;
	line-height: 1.45;
	color: var(--wf-muted);
	overflow-wrap: anywhere;
}
#webforge-page .wf-repo-selected.wf-ok {
	color: var(--wf-ok);
}
#webforge-page .wf-error {
	display: block;
	margin-top: 5px;
	color: var(--wf-danger);
	font-size: 12px;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
#webforge-page .wf-error:empty {
	display: none;
}
#webforge-page .wf-help-link {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin: 0 0 8px;
	font-size: 12.5px;
	font-weight: 600;
	color: var(--wf-primary);
	text-decoration: none;
	overflow-wrap: anywhere;
}
#webforge-page .wf-help-link::after {
	content: "\\2197";
	font-size: 12px;
}
#webforge-page .wf-help-link:hover {
	text-decoration: underline;
}
#webforge-page .wf-help-link:focus-visible {
	outline: 2px solid var(--wf-primary);
	outline-offset: 2px;
	border-radius: 4px;
}
#webforge-page .wf-status {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	font-size: 12px;
	line-height: 1.4;
	text-align: center;
	color: var(--wf-warn);
}
#webforge-page .wf-status::before {
	content: "";
	flex: 0 0 auto;
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: var(--wf-warn);
}
#webforge-page .wf-status.wf-ok {
	color: var(--wf-ok);
}
#webforge-page .wf-status.wf-ok::before {
	background: var(--wf-ok);
}
#webforge-page .wf-link {
	display: flex;
	flex-direction: column;
	gap: 2px;
	margin-top: 10px;
	padding: 11px 13px;
	border: 1px solid rgba(249, 115, 22, 0.35);
	border-radius: 11px;
	background: var(--wf-primary-soft);
	color: var(--wf-primary);
	font-size: 13.5px;
	font-weight: 700;
	line-height: 1.35;
	text-decoration: none;
	overflow-wrap: anywhere;
}
#webforge-page .wf-link:hover {
	border-color: var(--wf-primary);
}
#webforge-page .wf-link:focus-visible {
	outline: 2px solid var(--wf-primary);
	outline-offset: 2px;
}
#webforge-page .wf-link-title::after {
	content: " \\2197";
	font-weight: 400;
}
#webforge-page .wf-link-url {
	display: block;
	font-size: 11px;
	font-weight: 400;
	color: var(--wf-muted);
	text-decoration: underline;
	overflow-wrap: anywhere;
}
#webforge-page #wf-apk-link {
	border-color: rgba(111, 207, 151, 0.4);
	background: rgba(111, 207, 151, 0.1);
}
#webforge-page #wf-apk-link .wf-link-title {
	color: var(--wf-ok);
}
#webforge-page .wf-build-note {
	margin: 10px 0 0;
	padding: 9px 11px;
	border-radius: 9px;
	border-left: 3px solid var(--wf-primary);
	background: var(--wf-input);
	font-size: 11.5px;
	line-height: 1.5;
	color: var(--wf-muted);
}
#webforge-page .wf-footer {
	position: sticky;
	bottom: 8px;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin-top: 4px;
	padding: 10px;
	border: 1px solid var(--wf-border);
	border-radius: 14px;
	background: var(--wf-bg);
	box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
}
#webforge-page .wf-footer button {
	width: 100%;
}
#webforge-page [hidden] {
	display: none !important;
}
@media (max-width: 420px) {
	#webforge-page .wf-row {
		grid-template-columns: minmax(0, 1fr);
	}
	#webforge-page .wf-folder {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	}
	#webforge-page .wf-folder-path {
		grid-column: 1 / -1;
	}
}
@media (max-width: 340px) {
	#webforge-page .wf-inline {
		flex-direction: column;
		align-items: stretch;
	}
	#webforge-page .wf-inline button {
		width: 100%;
	}
}
`;
