// Draws ../fields.html: the fields of the Compare pane as they look in Umbraco's own editor, decided on
// 2027-01-01. Run `node fields.cjs` here. Static on purpose, no script in the page. Icons and the font are
// Umbraco's own, read from the installed backoffice, so run `pnpm install` in the package folder first.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../../../../../src/Umbraco.Community.UmbraDesktop/node_modules');
const icons = path.join(root, '@umbraco-cms/backoffice/dist-cms/packages/core/icon-registry/icons');
const fonts = path.join(root, '.pnpm', fs.readdirSync(path.join(root, '.pnpm')).find((d) => d.startsWith('@umbraco-ui+uui@')), 'node_modules/@umbraco-ui/uui/dist/assets/fonts');
const icon = (n) => fs.readFileSync(path.join(icons, `icon-${n}.js`), 'utf8').match(/<svg[\s\S]*<\/svg>/)[0].replace(/ class="[^"]*"/, ' aria-hidden="true"');
const font = (f, w) => `@font-face{font-family:Lato;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(fonts, f)).toString('base64')}) format("woff2")}`;

// ---- Pieces ---------------------------------------------------------------------------------------

const mark = (t) => `<mark>${t}</mark>`;
const input = (t, ro, cls = '') => `<span class="input ${ro ? 'ro' : ''} ${cls}">${t}</span>`;
const media = (n, name) => `<span class="media"><i class="pic p${n}"></i><span>${name}</span></span>`;
const toggle = (on, ro) => `<span class="tog ${on ? 'on' : ''} ${ro ? 'ro' : ''}"><i></i></span>`;
const block = (name, { cls = '', body = '', i = 'document', chevron = '' } = {}) =>
  `<div class="blk ${cls}"><div>${icon(i)}<span>${name}</span>${chevron ? icon(`navigation-${chevron}`) : ''}</div>${body}</div>`;
const tools = ['code', 'bold', 'italic', 'underline', 'text-align-left', 'text-align-center', 'text-align-right', 'bulleted-list', 'ordered-list', 'link', 'picture'];
const toolbar = `<div class="tb">${tools.map((n) => { try { return icon(n); } catch { return ''; } }).join('')}</div>`;
const rich = (inner, ro) => `<div class="rte ${ro ? 'ro' : ''}">${ro ? '' : toolbar}<div>${inner}</div></div>`;

/**
 * One field, spaced as Umbraco's `umb-property-layout`. The buttons are in its slot beside the name, where the
 * editor has its own menu. Restore only where the field differs.
 */
const field = (label, value, { pane = false, diff = false, about = '' } = {}) =>
  `<div class="fld ${diff ? 'diff' : ''}"><div class="lb"><b>${label}</b>${pane ? `<span class="acts">${diff ? `<i>${icon('undo')}</i>` : ''}<i>${icon('target')}</i></span>` : ''}${about ? `<small>${about}</small>` : ''}</div><div class="val">${value}</div></div>`;
const box = (name, ...fields) => `<div class="box"><div class="bh">${name}</div><div class="bb">${fields.join('')}</div></div>`;
const tabs = (on, changed = {}) => `<div class="tabs">${['Content', 'Settings', 'SEO'].map((t) => `<span class="${t === on ? 'on' : ''}">${t}${changed[t] ? '<em></em>' : ''}</span>`).join('')}</div>`;

const head = `<div class="head"><div class="pick"><span class="oi">${icon('globe')}</span><div><b>Published version</b><small>Live since December 30, 2026 at 10:43 AM</small></div>${icon('navigation-down')}</div></div>`;
const foot = (only) => `<div class="foot">${toggle(only)}<span>Only changes (4)</span><span class="sp"></span><span class="btn">${icon('undo')}Restore all</span></div>`;
const bar = `<div class="pbar">${icon('columns-2')}<span>Compare: Compare new</span><span class="sp"></span>${icon('refresh')}${icon('window-popout')}</div>`;
const pane = (tab, inner, { only = false } = {}) => `<div class="pane">${bar}${head}${tab}<div class="body">${inner}</div>${foot(only)}</div>`;

// ---- The page, with what was on screen --------------------------------------------------------------

const opened = (ro) => `<div class="in">${field('Quote', input(ro ? 'new in rte' : '', ro), { diff: true })}${field('By', input('Anna', ro))}</div>`;
const P = { pane: true }, D = { pane: true, diff: true };
const changed = { Content: 1, Settings: 1 };
const older = (open) => box('Content',
  field('Title', input('Draft, not published yet', true), D),
  field('Intro', input('THEIRS second save 34938', true, 'tall'), P),
  field('Body', rich(`<p>New rich text, longer</p>${block('new in rte', { cls: 'chg', chevron: open ? 'up' : 'down', body: open ? opened(true) : '' })}`, true), D),
  field('Image', media(1, 'Sea at noon'), P),
  field('Blocks', `<div class="blks">${block('First')}${block('Second', { cls: 'chg', chevron: 'down' })}${block('Third')}</div>`, D));
const mine = box('Content',
  field('Title', input('Draft, not published yet fhghjf')),
  field('Intro', input('THEIRS second save 34938', false, 'tall')),
  field('Body', rich(`<p>New rich text, longer!</p>${block('new in rte fsfsd')}`)),
  field('Image', media(1, 'Sea at noon')),
  field('Blocks', `<div class="blks">${block('First')}${block('Second, rewritten')}${block('Third')}</div>`));
const settings = box('Page', field('Button text', input(`See ${mark('every')} deal`, true), D), field('Hide in navigation', toggle(true, true), P), field('Related page', block('About us'), P));

const wtab = (n, i, on) => `<span class="wt ${on ? 'on' : ''}">${icon(i)}${n}</span>`;
const win = `<div class="win"><div class="cap">${icon('documents')}<span>Content editor</span></div><div class="cols"><div class="ed"><div class="pbar"><span class="sp"></span>${icon('eye')}<span>Preview</span></div>
<div class="head">${icon('document')}<span class="input nm">Compare new<span>English (United States)</span></span><span class="sp"></span>${wtab('Content', 'document', true)}${wtab('Info', 'info')}</div>${tabs('Content')}<div class="body">${mine}</div>
<div class="foot"><span class="sp"></span><span class="btn">Save…</span><span class="btn positive">Save and publish…</span></div></div>${pane(tabs('Content', changed), older(false))}</div></div>`;
const scene = (name, why, html) => `<div class="scene"><h2>${name}</h2><p>${why}</p>${html}</div>`;

const css = `${font('LatoLatin-Regular.woff2', 400)}${font('LatoLatin-Bold.woff2', 700)}
:root{color-scheme:light;--ink:#060606;--soft:#4b4a52;--link:#1b264f;--act:#283a97;--line:#e9e9eb;--edge:#d8d7d9;--bg:#f3f3f5;--yel:#ffd621}
*{box-sizing:border-box;min-width:0}body{margin:0;background:#dfe1ea;color:var(--ink);font:14px/1.5 Lato,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:1600px;margin:0 auto;padding:32px 24px 64px}h1{font-size:28px;line-height:1.2;margin:0 0 6px}h2{font-size:18px;line-height:1.3;margin:0 0 4px}
.lede,.scene>p{color:#363a4d;margin:0 0 16px;max-width:820px}.lede{font-size:16px;margin-bottom:22px}
svg{width:16px;height:16px;flex:none;display:block}.sp{flex:1}small{font-size:13px;color:var(--soft)}p{margin:0 0 12px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 22px;margin-top:48px}.scene{display:grid;grid-template-rows:subgrid;grid-row:span 3}
.scene .pane{border-radius:4px;box-shadow:0 8px 26px rgba(20,26,60,.18);height:800px}
.win{border-radius:8px;overflow:hidden;box-shadow:0 18px 48px rgba(20,26,60,.32);background:#fff}
.cap{height:40px;padding:0 16px;display:flex;align-items:center;gap:10px;background:#1b264f;color:#fff}
.cols{display:grid;grid-template-columns:minmax(0,1fr) 560px;height:1010px}.cols .pane{border-left:4px solid #dcdce3}
.ed,.pane{display:flex;flex-direction:column;background:#fff;overflow:hidden}
.pbar{height:30px;flex:none;padding:0 14px;display:flex;align-items:center;gap:10px;background:#f7f7f8;border-bottom:1px solid var(--line);font-size:13px;color:var(--link)}
.head{height:70px;flex:none;display:flex;align-items:center;gap:12px;padding:0 18px;border-bottom:1px solid var(--edge)}
.nm{width:380px;display:flex;justify-content:space-between}.wt{display:grid;justify-items:center;gap:3px;align-content:center;height:70px;padding:0 14px;color:var(--link);border-bottom:4px solid transparent}.wt svg{width:20px;height:20px}.wt.on{border-color:#f5c1bc}
.tabs{height:48px;flex:none;display:flex;padding:0 6px;border-bottom:1px solid var(--edge)}.tabs span{display:flex;align-items:center;gap:7px;padding:0 16px;color:var(--link);border-bottom:4px solid transparent;border-top:4px solid transparent}.tabs .on{border-bottom-color:#f5c1bc}.tabs em{width:9px;height:9px;border-radius:50%;background:var(--yel);box-shadow:0 0 0 1px #b99400}
.body{flex:1;overflow:hidden;background:var(--bg);padding:24px}.foot{flex:none;display:flex;align-items:center;gap:10px;height:54px;padding:0 18px;border-top:1px solid var(--edge)}
.box{background:#fff;border:1px solid var(--line);border-radius:3px}.bh{padding:12px 18px;border-bottom:1px solid var(--line)}.bb{padding:0 18px;container-type:inline-size}
.fld{padding:24px 0;position:relative;display:grid;grid-template-columns:200px minmax(0,1fr);column-gap:30px}.fld>*{grid-column:span 2}.val{margin-top:9px}
@container(width>700px){.fld>*{grid-column:span 1}.val{margin-top:0}}
.fld.diff::before{content:"";position:absolute;left:-18px;top:20px;bottom:20px;width:5px;background:var(--yel)}
.lb{display:flex;flex-wrap:wrap;align-items:center;align-content:start;align-self:start;gap:0 6px}.lb b{line-height:22px}.lb small{width:100%}.acts{display:flex;gap:2px;margin:-3px 0}.acts i{display:grid;place-items:center;width:28px;height:28px;border-radius:3px;color:var(--link)}.acts i:first-child:not(:last-child){}
.input{display:block;width:100%;border:1px solid var(--edge);border-radius:3px;padding:5px 10px;background:#fff}.input.tall{min-height:50px}.ro{background:#f6f6f7!important}
.input.nm{display:flex;width:380px}
mark{background:#ffe885;color:inherit;border-radius:2px;padding:0 1px}
.rte{border:1px solid var(--edge);border-radius:3px;background:#fff}.tb{display:flex;gap:16px;padding:14px 16px;border-bottom:1px solid var(--edge);color:var(--link)}.rte>div:last-child{padding:16px;min-height:110px}
.blks{display:grid;gap:4px}.blk{border:1px solid var(--edge);border-radius:3px;background:#fff}.blk>div:first-child{display:flex;align-items:center;gap:10px;height:46px;padding:0 12px}.blk>div:first-child span{flex:1}
.blk.chg>div:first-child{background:#fff4c2}.blk.chg{border-color:#e0c04a}.in{border-top:1px solid #e0c04a;padding:0 18px}.in .fld{padding:16px 0}.in .fld.diff::before{top:14px;bottom:14px}
.media{display:block;width:160px;border:1px solid var(--edge);border-radius:3px;overflow:hidden;background:#fff}.media>span{display:block;padding:7px 12px}.pic{display:block;height:84px}.p1{background:radial-gradient(circle at 74% 34%,#fff3c4 0 9px,transparent 10px),linear-gradient(#8fd0f2 0 38%,#bfe5f7 48%,#4f93b5 48% 66%,#ecd8a6 66%)}
.tog{display:inline-block}.tog i{display:block;width:38px;height:20px;border-radius:10px;background:#fff;border:1px solid #a1a1a1;position:relative}.tog i::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#8b8b8b}.tog.on i{background:var(--act);border-color:var(--act)}.tog.on i::after{left:20px;background:#fff}.tog.ro{background:none!important}.tog.ro i{opacity:.55}
.btn{display:inline-flex;align-items:center;gap:6px;height:33px;padding:0 16px;border-radius:3px;font-weight:700;color:var(--link);background:#f3f3f5;white-space:nowrap}.btn.positive{background:#0b8152;color:#fff}
.pick{display:flex;align-items:center;gap:11px;width:100%;height:50px;border:1px solid #a1a1a1;border-radius:3px;padding:0 12px 0 9px;color:var(--link)}.pick>div{flex:1}.pick b{display:block;font-size:16px;line-height:1.3;color:var(--ink)}.pick small{display:block;line-height:1.3;font-size:12px}.oi{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--act);color:#fff}`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Compare fields</title><style>${css}</style></head><body><main>
<h1>The same fields, in the same place</h1><p class="lede">White box, same spacing, same tabs as the editor. A yellow line marks a field that is different. Restore and Show in editor are icons beside the title, with their name in a tooltip.</p>${win}
<div class="grid">${scene('A changed block', 'The block in the text is yellow. Click it and it opens where it stands. It is no longer listed a second time.', pane(tabs('Content', changed), older(true)))}
${scene('Another tab', 'A yellow dot says which tabs have changes. The pane goes along when you change tabs in the editor.', pane(tabs('Settings', changed), settings))}
${scene('Only changes', 'The same view without the fields that are equal, and without the tabs that have no changes.', pane(tabs('Content', changed).replace(/<span class="">SEO<\/span>/, ''), box('Content', field('Title', input('Draft, not published yet', true), D), field('Body', rich(`<p>New rich text, longer</p>${block('new in rte', { cls: 'chg', chevron: 'down' })}`, true), D), field('Blocks', `<div class="blks">${block('First')}${block('Second', { cls: 'chg', chevron: 'down' })}${block('Third')}</div>`, D)), { only: true }))}</div>
</main></body></html>`;
fs.writeFileSync(path.join(__dirname, '../fields.html'), html);
