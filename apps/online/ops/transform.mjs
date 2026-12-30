// Rebuild the online template from the current offline workbench UI.
// Runs on the owner's PC; the normal build needs only the generated ui/workbench.html.
import fs from 'node:fs';
import {strict as assert} from 'node:assert';

const sourcePath = new URL('../../../项目经营工作台_离线版.html', import.meta.url);
let text = fs.readFileSync(sourcePath, 'utf8').replaceAll('\r\n', '\n');

function replaceBlock(start, end, replacement = '', label = '') {
  const a = text.indexOf(start);
  assert(a >= 0, `missing start: ${label || start.slice(0, 60)}`);
  assert(text.indexOf(start, a + 1) < 0, `duplicate start: ${label || start.slice(0, 60)}`);
  const b = text.indexOf(end, a + start.length);
  assert(b > a, `missing end: ${label || end.slice(0, 60)}`);
  text = text.slice(0, a) + replacement + text.slice(b);
}
function once(from, to, label = '') {
  const a = text.indexOf(from);
  assert(a >= 0, `missing: ${label || from.slice(0, 80)}`);
  assert(text.indexOf(from, a + 1) < 0, `duplicate: ${label || from.slice(0, 80)}`);
  text = text.slice(0, a) + to + text.slice(a + from.length);
}
function subRegex(re, to, label = '') {
  const matches = text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
  assert(matches && matches.length === 1, `regex count ${matches?.length ?? 0}: ${label}`);
  text = text.replace(re, to);
}

// 1. Strip embedded workbook snapshots, attachments and seed data.
const seedPrefixes = [
  'globalThis.WorkbenchProjectReceivableAttachments = ',
  'globalThis.WorkbenchShipmentFolderTree = ',
  'globalThis.WorkbenchShipmentFolderAttachments = ',
  'globalThis.WorkbenchShipmentProjectFiles = ',
  'globalThis.WorkbenchSummaryAttachments = ',
  'globalThis.WorkbenchSeed = ',
  'globalThis.WorkbenchSeedVersion = ',
  'globalThis.WorkbenchSeedUsers = ',
  'globalThis.WorkbenchKlaxCatalog = ',
  'globalThis.WorkbenchRockCatalogs = ',
  'globalThis.WorkbenchRockCatalogSets = ',
  'globalThis.WorkbenchProductImages = ',
  'globalThis.WorkbenchProcurementContactSeedVersion = ',
  'globalThis.WorkbenchProcurementRemovedContactIds = ',
  'globalThis.WorkbenchProcurementRemovedContactNames = ',
  'globalThis.WorkbenchProcurementSeedContacts = ',
];
text = text.split('\n').filter(line => !seedPrefixes.some(prefix => line.startsWith(prefix))).join('\n');

// 2. The procurement contact seed merge belongs to the offline snapshot only.
replaceBlock(
  "      const seedContacts = root.WorkbenchProcurementSeedContacts;",
  "    function categories() {",
  "    }\n\n",
  'procurement seed merge'
);

// 3. Wrap the whole application in the cloud client bootstrap.
once(
  '<script data-page-node-id="jbDbF8OZryJ5zKP2bHeu0y" data-pnid-children="FE4Yuuv4vC9K67Oz7sOSrH">',
  '<script>\n(async function(){\n\'use strict\';\ntry {\n/* CLOUD_CLIENT */\n',
  'script opening'
);
once(
  '})();\n  </script>',
  `})();
} catch(e) {
 document.body.classList.add('is-locked');
 document.getElementById('auth-gate').hidden=false;
 document.getElementById('boot-message').textContent='工作台加载失败，请检查网络后重试。';
 document.getElementById('boot-retry').hidden=false;
 console.error('Unable to load workspace',e);
}
})();
  </script>`,
  'script closing'
);

// 4. Cloud styles, loading gate and sidebar status button.
const cloudCss = `
#cloud-status{display:flex;align-items:center;gap:9px;border:0;background:transparent;text-align:left;color:#b8d5d3;min-height:34px;cursor:pointer;font:inherit;font-size:12px}
#cloud-status:hover{color:#fff}
#cloud-status i{width:7px;height:7px;border-radius:50%;background:#65d6b7;box-shadow:0 0 0 3px #65d6b61c}
#cloud-status[data-kind=warning] i{background:#ffbf67;box-shadow:0 0 0 3px #ffbf671a}
#cloud-status[data-kind=busy] i{background:#8bc8e6;box-shadow:none}
#cloud-alert{position:fixed;right:20px;bottom:24px;max-width:min(410px,92vw);z-index:50;color:#764621;background:#fff7e8;border:1px solid #f4d298;padding:13px 16px;border-radius:10px;box-shadow:0 6px 20px #3d2b0617;font-size:14px}
#cloud-alert button{font-size:inherit;color:inherit;font-weight:650;border:none;background:none;text-decoration:underline}
#auth-gate .auth-card{max-width:355px;text-align:center;padding:26px 24px}
#auth-gate p{color:#56716e;margin:12px 0}
#auth-gate a{color:var(--teal-dark)}
#cloud-status:focus-visible{outline:2px solid #7de1ce}
[data-enabled=pending] .employee-status{color:#97621b}
[data-enabled=pending] .employee-status::before{background:#d38c35}
.employee-table .row-actions .row-action-btn{white-space:nowrap}
#settings-dialog .table-wrap{max-height:58vh}
#settings-dialog #archive-files .text-button{white-space:normal;text-align:left}
.cloud-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
`;
once('</style>', cloudCss + '</style>', 'cloud css');
{
  const a = text.indexOf('  <div id="auth-gate" class="auth-gate"');
  const b = text.indexOf('  <a data-page-node-id="WgCVZvmBJ9X0UP9zR8kX7Z" class="skip-link"', a);
  assert(a >= 0 && b > a, 'auth gate block');
  text = text.slice(0, a) + `  <div id="auth-gate" class="auth-gate" role="status">
<section class="auth-card"><strong>项目经营工作台</strong><p id="boot-message">正在同步工作台数据…</p><a href="/" hidden id="boot-retry">重新加载</a></section></div>
<aside id="cloud-alert" hidden role="alert">其他人已更新数据。请先复制未保存的内容，关闭编辑窗口后再更新。<button type="button" id="cloud-reload">更新数据</button></aside>
` + text.slice(b);
}
subRegex(
  /<div[^>]*class="sidebar-footer">[\s\S]*?<\/div>/,
  '      <button type="button" class="sidebar-footer" id="cloud-status"><i aria-hidden="true"></i><span aria-live="polite">正在连接…</span></button>',
  'sidebar footer'
);

// 5. Remove offline password hashing and local account store.
replaceBlock(
  '  function sha256Hex(input) {',
  '  const systemModules = [',
  '',
  'password helpers'
);
replaceBlock(
  '  function defaultSystemUsers() {',
  '  let systemUsers = defaultSystemUsers();',
  `  function defaultSystemUsers(){return cloud.people}

  function normalizeSystemUsers(list) {
    const defaults = defaultSystemUsers();
    const raw = Array.isArray(list) && list.length ? list : defaults;
    const normalized = raw.filter(item => item && typeof item === 'object' && String(item.name ?? '').trim()).map(item => {
      const builtIn = item.id === 'admin' || Boolean(item.builtIn);
      const name = String(item.name).trim();
      const username = String(item.username ?? (builtIn ? 'admin' : name)).trim() || (builtIn ? 'admin' : name);
      const modulePerms = buildModulePerms(item, builtIn);
      const { modules, actions } = summarizeModulePerms(modulePerms);
      const dataScope = ['all','self','custom'].includes(item.dataScope) ? item.dataScope : 'all';
      const allowedOwners = Array.isArray(item.allowedOwners) ? [...new Set(item.allowedOwners.map(x => String(x ?? '').trim()).filter(Boolean))] : [];

      return {
        id: String(item.id || \`user-\${Date.now()}\`),
        username,
        name,
        role: String(item.role ?? '').trim() || (builtIn ? '系统管理员' : '工作台成员'),
        builtIn,
        enabled: builtIn ? true : item.enabled !== false,
        version:item.version, hasPassword:item.hasPassword===true,

        modulePerms,
        modules,
        actions,
        dataScope: builtIn ? 'all' : dataScope,
        allowedOwners,
        note: String(item.note ?? '').trim(),
        updatedAt: String(item.updatedAt ?? ''),
      };
    });

    return normalized;
  }
  `,
  'system users'
);
once(
  "    if (!real) return systemUsers.find(user => user.id === 'admin') ?? systemUsers[0];",
  "    if (!real) throw new Error('会话已过期，请重新登录。');",
  'current user fallback'
);
once(
  '  function canDo(action, view = state.view) {\n    const user = currentSystemUser();',
  '  function canDo(action, view = state.view) {\n    if (previewUserId) return false;\n    const user = currentSystemUser();',
  'preview guard'
);

// 5b. The workspace bootstrap uses await, so its main closure must be async.
once("(function () {\n  'use strict';\n\n  const model = globalThis.WorkbenchModel;", "(async function () {\n  'use strict';\n\n  const model = globalThis.WorkbenchModel;", 'main closure async');

// 6. Replace offline login/session/IndexedDB layer with the cloud workspace layer.
replaceBlock(
  '  function readSavedSessionUserId() {',
  "  const editsKey = 'receivableEdits';",
  '',
  'session functions'
);
once(
  "  const storagePrefix = `项目经营工作台 ${new URL('.', location.href).pathname} `;\n  let database;\n",
  '',
  'storage prefix'
);
replaceBlock(
  '  function openDatabase() {',
  '  function toast(message) {',
  '/* ONLINE_WORKSPACE */\n\n',
  'offline storage'
);
once(
  "  const selectedOwnerKey = 'projectSummarySelectedOwner';",
  "  const selectedOwnerKey = 'ys-summary-owner:'+cloud.actor;",
  'owner key prefix'
);

// 7. Settings: manage accounts through the server API.
once(
  '密码留空即可保留原密码。',
  "${user?.hasPassword?'密码留空将保留原密码。':'请先为该员工设置线上密码。'}",
  'settings description'
);
once(
  "用于登录，例如 houli 或 侯丽",
  '输入员工的登录账号',
  'username placeholder'
);
once(
  "${editing ? '重置登录密码（留空不改）' : '登录密码（必填）'}",
  "${editing && user?.hasPassword ? '重置登录密码（留空不改）' : '登录密码（必填）'}",
  'password label'
);
once(
  "${editing ? '' : ' required'}",
  "${editing && user?.hasPassword ? '' : ' required'}",
  'password required'
);
once(
  "${editing ? '留空保持原密码' : '至少 4 位字符'}",
  "${editing && user?.hasPassword ? '留空保持原密码' : '至少 8 位字符'}",
  'password placeholder'
);
replaceBlock(
  '      let passwordSalt = editing && user ? user.passwordSalt : makePasswordSalt();',
  '      const nextUser = {',
  '',
  'password hash prep'
);
once(
  `        enabled: builtIn ? true : form.elements.enabled.checked,
        passwordSalt,
        passwordHash,
        isDefaultPassword,
        modulePerms,`,
  `        enabled: builtIn ? true : form.elements.enabled.checked,
        version: user?.version,

        modulePerms,`,
  'nextUser password fields'
);
once(
  `        const nextList = editing ? systemUsers.map(item => item.id === nextUser.id ? nextUser : item) : [...systemUsers,nextUser];
        systemUsers = normalizeSystemUsers(await updateLocalChanges(systemUsersKey,defaultSystemUsers(),() => nextList));
        if (!nextUser.enabled && previewUserId === nextUser.id) previewUserId = null;`,
  `        const result=await cloud.call('/api/person',{person:nextUser,create:!editing,password:newPwd});
        cloud.people=result.people;
        systemUsers=normalizeSystemUsers(cloud.people);
        form.elements.password.value='';
        if (!nextUser.enabled && previewUserId === nextUser.id) previewUserId = null;`,
  'person save'
);
once(
  `      } catch {
        errorBox.textContent = '浏览器存储不可用，权限设置未保存。';
        controls.forEach(c => { c.disabled = false; });
      }`,
  `      } catch(error) {
        errorBox.textContent=error.message;
        controls.forEach(c => { c.disabled = false; });
      }`,
  'person save catch'
);

// Employee list adjustments for online accounts.
once(
  `    const employees = systemUsers.filter(user => !user.builtIn);
    const enabled = employees.filter(user => user.enabled).length;
    const add = '<button type="button" class="button primary" data-settings-add>＋ 添加员工</button>';
    const head = heading('员工管理','点击员工姓名设置模块权限和数据范围。',employees.length ? add : '');`,
  `    const employees = systemUsers.filter(user => !user.builtIn);
    const pending=employees.filter(user=>user.enabled&&!user.hasPassword).length;
    const enabled=employees.filter(user=>user.enabled&&user.hasPassword).length;
    const add=previewUserId?'':'<button type="button" class="button primary" data-settings-add>＋ 添加员工</button>';
    const tools='<div class="cloud-tools">'+(previewUserId?'':'<button type="button" class="button" data-online-history>操作记录</button>')+(employees.length?add:'')+'</div>';
    const head=heading('员工管理','点击员工姓名，设置登录密码、模块权限和数据范围。',tools);`,
  'renderEmployees head'
);
once(
  '<tr data-employee-id="${id}" data-enabled="${user.enabled}">',
  '<tr data-employee-id="${id}" data-enabled="${user.enabled&&!user.hasPassword?\'pending\':user.enabled}">',
  'employee data-enabled'
);
once(
  '<td><span class="employee-status">${user.enabled ? \'已启用\' : \'已停用\'}</span></td>',
  '<td><span class="employee-status">${!user.enabled ? \'已停用\' : user.hasPassword ? \'已启用\' : \'待设置密码\'}</span></td>',
  'employee status'
);
once(
  `          <button type="button" class="row-action-btn row-action-edit" data-settings-edit="\${id}">设置权限</button>
          \${user.enabled && !current ? \`<button type="button" class="row-action-btn" data-settings-preview="\${id}">预览视角</button>\` : ''}`,
  `          <button type="button" class="row-action-btn row-action-edit" data-settings-edit="\${id}">\${current?'修改密码':user.hasPassword?'设置权限':'设置密码'}</button>
          \${authenticatedUser()?.builtIn && !previewUserId && user.enabled && !current ? \`<button type="button" class="row-action-btn" data-settings-preview="\${id}">预览视角</button>\` : ''}`,
  'employee actions'
);
once(
  `            <button type="button" data-employee-status="true" aria-pressed="false">已启用 \${enabled}</button>
            <button type="button" data-employee-status="false" aria-pressed="false">已停用 \${employees.length - enabled}</button>`,
  `            <button type="button" data-employee-status="true" aria-pressed="false">已启用 \${enabled}</button>
            \${pending?\`<button type="button" data-employee-status="pending" aria-pressed="false">待设置密码 \${pending}</button>\`:""}
            <button type="button" data-employee-status="false" aria-pressed="false">已停用 \${employees.length - enabled - pending}</button>`,
  'employee tabs'
);
replaceBlock(
  '  function renderSettings() {',
  '  function openChangePasswordDialog(',
  `  function renderSettings() {
    if (settingsEditor) return renderSettingsEditorPage();
    return renderEmployees();
  }

`,
  'renderSettings'
);
replaceBlock(
  '  function openChangePasswordDialog(',
  '  function openSettingsUserPage(',
  `  function openChangePasswordDialog(origin = document.activeElement) {
    const user = authenticatedUser();
    if (!user) return;
    settingsDialog.innerHTML = \`<div class="dialog-head"><h2 id="settings-dialog-title">修改登录密码 · \${escape(user.name)}</h2><button type="button" class="button" data-close-settings>关闭</button></div>
      <form class="dialog-body settings-form" id="settings-pwd-form">
        <label class="field">当前密码<input name="oldPwd" type="password" required autocomplete="current-password" placeholder="请输入当前登录密码"></label>
        <label class="field">新密码<input name="newPwd" type="password" required minlength="8" maxlength="128" autocomplete="new-password" placeholder="至少 8 位字符"></label>
        <label class="field">确认新密码<input name="confirmPwd" type="password" required minlength="8" maxlength="128" autocomplete="new-password" placeholder="请再次输入新密码"></label>
        <p class="error-text" id="settings-pwd-error" role="status" style="margin:0"></p>
        <div class="form-actions"><button type="button" class="button" data-close-settings>取消</button><button type="submit" class="button primary">保存新密码</button></div>
      </form>\`;
    const form = $('#settings-pwd-form',settingsDialog);
    const err = $('#settings-pwd-error',form);
    settingsDialog.querySelectorAll('[data-close-settings]').forEach(btn => btn.addEventListener('click', () => settingsDialog.close()));
    settingsDialog.addEventListener('close',() => { if (origin?.isConnected) origin.focus({preventScroll:true}); },{once:true});
    form.addEventListener('submit',async event => {
      event.preventDefault();
      err.textContent = '';
      const oldPwd = form.elements.oldPwd.value;
      const newPwd = form.elements.newPwd.value;
      const confirmPwd = form.elements.confirmPwd.value;

      if (newPwd.length < 8) { err.textContent = '新密码长度至少需要 8 位。'; form.elements.newPwd.focus(); return; }
      if (newPwd !== confirmPwd) { err.textContent = '两次输入的新密码不一致。'; form.elements.confirmPwd.focus(); return; }
      const save=form.querySelector('button[type=submit]');
      save.disabled=true;
      try {
        await cloud.call('/api/password',{oldPwd,newPwd});
        form.reset();settingsDialog.close();settingsDialog.textContent='';render();
        toast('登录密码已更新，其他设备需重新登录。');
      } catch(error) { err.textContent=error.message;save.disabled=false }

    });
    settingsDialog.showModal();
  }

`,
  'change password dialog'
);
once(
  `    if (!isAdminSession() || !canAccessView('settings') || state.view !== 'settings') return;
    if (state.dataset === 'employees' && user?.builtIn) return;
    settingsEditor = user ? { mode:'edit', userId:user.id } : { mode:'create', userId:'' };`,
  `    if (!isAdminSession() || !canAccessView('settings') || state.view !== 'settings') return;
    if (previewUserId || user?.builtIn) return;
    if (user?.id === loggedInUserId) { openChangePasswordDialog(); return; }
    if (!authenticatedUser()?.builtIn && user?.modulePerms?.settings?.view) { toast('该员工的权限需由管理员设置。'); return; }
    settingsEditor = user ? { mode:'edit', userId:user.id } : { mode:'create', userId:'' };`,
  'open settings user page'
);
replaceBlock(
  '  function openSettingsDeleteDialog(',
  '  function render() {',
  '',
  'delete account dialog'
);

// 8. Cloud-only source page action and click handlers.
once(
  "    return `${heading('数据来源','核对导入范围和金额口径。')}",
  "    return `${heading('数据来源','核对导入范围和金额口径。',authenticatedUser()?.builtIn&&!previewUserId?'<button type=\"button\" class=\"button\" data-original-files>原始归档</button>':'')}",
  'sources archive button'
);
once(
  "      <li>导入快照、应收修改、发货分类、跟进及采购记录保存在当前浏览器。本地修改用于看板和 CSV，来源核对使用导入值。</li>",
  "      <li>导入和修改保存至服务器，其他员工会按权限收到更新。看板及 CSV 使用最新数据，来源核对使用工作簿导入时的数据。</li>",
  'sources policy'
);
once(
  `    else if (action.settingsDelete) openSettingsDeleteDialog(systemUsers.find(u => u.id === action.settingsDelete),control);
    else if ('settingsExport' in action) exportSystemUsersConfig();`,
  '',
  'settings event branches'
);
once(
  "    else if (action.settingsPreview) enterPreviewUser(action.settingsPreview);",
  `    else if (action.settingsPreview) enterPreviewUser(action.settingsPreview);
    else if ('onlineHistory' in action) showHistory();
    else if ('originalFiles' in action) downloadArchive();`,
  'cloud event branches'
);

// 9. Server-safe identifiers and import persistence.
once(
  '        const id = String(Math.max(0,...latest.map(item => Number(item.id))) + 1);',
  '        const id = crypto.randomUUID();',
  'summary folder id'
);
once(
  '      n: Math.min(0,...newReceivables.map(record => record.n)) - 1,',
  '      n: -(Date.now() * 10 + Math.floor(Math.random() * 10)),',
  'local row id'
);
once(
  "          await localWrite('sources',{__seedVersion:SEED_VERSION,sources:next});",
  "          await localWrite('sources',next);",
  'import save'
);

// 10. Boot: replace the offline login/IDB start-up with the cloud workspace bootstrap.
replaceBlock(
  "  $('#auth-login-form')?.addEventListener('submit',event => {",
  "  window.addEventListener('hashchange',renderProductRoute);",
  '',
  'offline login handler'
);
replaceBlock(
  '  (async () => {\n    try {\n      database = await openDatabase();',
  "  (() => {\n    const columnWidthKey = 'projectSummaryColumnWidths';",
  `  try { await applyWorkspace(); } catch (error) {
    document.body.classList.add('is-locked');
    document.getElementById('auth-gate').hidden=false;
    document.getElementById('boot-message').textContent='工作台加载失败，请检查网络后重试。';
    document.getElementById('boot-retry').hidden=false;
    console.error('Unable to load workspace',error);
    return;
  }
  $('#cloud-status').addEventListener('click',()=>syncNow(true));
  $('#cloud-reload').addEventListener('click',()=>syncNow(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncNow()});
  window.addEventListener('online',()=>syncNow());
  window.addEventListener('offline',()=>cloud.mark('网络已断开','warning'));
  setInterval(()=>syncNow(),12000);

`,
  'boot'
);

// 11. Normalize online wording and strip design-tool attributes.
text = text
  .replace(/ data-(?:page-node-id|pnid-children)="[^"]*"/g, '')
  .replace(/<!--pnid:[^>]*-->/g, '')
  .replace(/\n{3,}/g, '\n\n')
  .replaceAll('minlength="4" maxlength="64"', 'minlength="8" maxlength="128"')
  .replaceAll('newPwd.length < 4', 'newPwd.length < 8')
  .replaceAll('至少 4 位', '至少 8 位')
  .replaceAll('至少需要 4 位', '至少需要 8 位')
  .replaceAll('浏览器存储不可用', '未能同步到服务器')
  .replaceAll('请检查浏览器本地存储', '请检查网络连接')
  .replaceAll('本机存储', '服务器')
  .replaceAll('本机', '服务器')
  .replaceAll('本地添加', '员工添加')
  .replaceAll('本地新建', '新增')
  .replaceAll('本地工作台', '工作台')
  .replaceAll('本地', '线上');

assert(text.length < 900000, 'template unexpectedly large');
assert(!/indexedDB|passwordHash|passwordSalt|auth-login-form|data:application\/pdf;base64|dataUrl":"data:|https:\/\/alidocs\.dingtalk\.com/.test(text), 'check template for local data or secrets');
for (const m of text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
  try { new Function(m[1]); } catch (e) { fs.writeFileSync('E:/YS-WORK/.local/workbench.debug.html', text); throw e; }
}
fs.writeFileSync(new URL('../ui/workbench.html', import.meta.url), text.replace(/\n+$/, '') + '\n');
console.log('Template bytes', Buffer.byteLength(text));
