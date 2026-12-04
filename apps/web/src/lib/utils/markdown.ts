import { Marked, type Tokens } from 'marked';

/**
 * 渲染赛事规则 Markdown。
 *
 * 安全模型：不解析、不信任 Markdown 中的原始 HTML，也不依赖事后黑名单正则。
 * - 原始 HTML 一律按文本转义，因此不能产生任何标签/事件属性（SVG、MathML 等同样被转义）。
 * - 链接与图片使用严格协议白名单；相对地址允许，协议在实体解码与控制字符剥离后再判断，
 *   防止 `&#106;avascript:`、`java\tscript:` 之类绕过。
 * - 渲染出的属性值统一转义，`&`、引号无法逃出属性。
 *
 * 纯字符串处理，SSR（含 Cloudflare Workers）与浏览器输出一致，无额外依赖。
 */

const LINK_PROTOCOLS: Record<string, true> = {
	'http:': true,
	'https:': true,
	'mailto:': true,
	'tel:': true,
};
const IMAGE_PROTOCOLS: Record<string, true> = { 'http:': true, 'https:': true };

/** 可能影响 URL scheme 解析的 HTML 命名实体（其余命名实体不产生 ASCII 协议字符）。 */
const NAMED_ENTITIES: Record<string, string> = {
	colon: ':',
	tab: '\t',
	newline: '\n',
	sol: '/',
	bsol: '\\',
	period: '.',
	quest: '?',
	num: '#',
	percnt: '%',
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	lpar: '(',
	rpar: ')',
	semi: ';',
	equals: '=',
	plus: '+',
	comma: ',',
	excl: '!',
	ast: '*',
	dollar: '$',
	lowbar: '_',
	nbsp: '\u00a0',
};

const ENTITY_PATTERN = /&(?:#(\d{1,7});?|#[xX]([0-9a-fA-F]{1,6});?|([a-zA-Z][a-zA-Z0-9]{1,31});)/g;

function decodeNumeric(code: number): string {
	if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '\ufffd';
	if (code >= 0xd800 && code <= 0xdfff) return '\ufffd';
	return String.fromCodePoint(code);
}

/** 解码 HTML 实体（迭代几次以覆盖 `&amp;#106;` 之类的嵌套编码）。 */
function decodeEntities(input: string): string {
	let out = input;
	for (let i = 0; i < 3; i++) {
		const next = out.replace(ENTITY_PATTERN, (match, dec, hex, name) => {
			if (dec) return decodeNumeric(Number.parseInt(dec, 10));
			if (hex) return decodeNumeric(Number.parseInt(hex, 16));
			const decoded = NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()];
			return decoded ?? match;
		});
		if (next === out) break;
		out = next;
	}
	return out;
}

/**
 * 校验 URL 并返回可安全写入 href/src 的原文（调用方仍需转义）。
 * 返回 null 表示协议不被允许。
 */
function sanitizeUrl(raw: string | null | undefined, allowed: Record<string, true>): string | null {
	if (raw == null) return null;
	const value = String(raw);
	if (!value.trim()) return null;

	// 浏览器在解析 URL 前会解码实体并丢弃控制字符/空白。
	const probe = decodeEntities(value)
		.replace(/[\u0000-\u0020\u007f-\u009f]/g, '')
		.trim();
	if (!probe) return null;

	const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(probe);
	if (!scheme) return value; // 相对地址（/path、./x、#anchor、query 等）

	return allowed[`${scheme[1].toLowerCase()}:`] === true ? value : null;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

const marked = new Marked({
	async: false,
	breaks: true,
	gfm: true,
	renderer: {
		/** 原始 HTML（块级与行内，含 SVG/MathML）不作为标签输出，只按文本展示。 */
		html({ text }: Tokens.HTML | Tokens.Tag): string {
			return escapeHtml(text);
		},

		link({ href, title, tokens }: Tokens.Link): string {
			const inner = this.parser.parseInline(tokens);
			const safe = sanitizeUrl(href, LINK_PROTOCOLS);
			if (!safe) return inner;
			const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
			return `<a href="${escapeHtml(safe)}"${titleAttr} rel="noopener noreferrer nofollow">${inner}</a>`;
		},

		image({ href, text, title }: Tokens.Image): string {
			const alt = text ?? '';
			const safe = sanitizeUrl(href, IMAGE_PROTOCOLS);
			if (!safe) return escapeHtml(alt);
			const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
			return `<img src="${escapeHtml(safe)}" alt="${escapeHtml(alt)}"${titleAttr} loading="lazy">`;
		},
	},
});

export function renderMarkdown(src: string | null | undefined): string {
	if (!src || !src.trim()) return '';
	return marked.parse(src) as string;
}
