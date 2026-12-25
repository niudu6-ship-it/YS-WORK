// Rebuild the online template only when the original offline UI changes.
// This runs on the owner's PC. The normal build needs only the stripped output.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';
const input=fs.readFileSync('../../项目经营工作台_离线版.html');
assert.equal(createHash('sha256').update(input).digest('hex').toUpperCase(),'AB17C0A4206F853ACDE12FB8C4CF34E1431BB2DD8A2CFEE2D63F1B59F8F57E44','Offline version changed; review field mappings and exclusions first');
const lines=['',...input.toString('utf8').split(/\r?\n/)];
function replace(a,b,s=''){
  for(let i=a;i<=b;i++)lines[i]='';
  lines[a]=s
}
function sub(i,from,to){
  assert(lines[i].includes(from),'unexpected original line '+i);lines[i]=lines[i].replace(from,to)
}
replace(1296,1296,`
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
</style>`);
replace(1299,1323,`<div id="auth-gate" class="auth-gate" role="status">
<section class="auth-card"><strong>项目经营工作台</strong><p id="boot-message">正在同步工作台数据…</p><a href="/" hidden id="boot-retry">重新加载</a></section></div>
<aside id="cloud-alert" hidden role="alert">其他人已更新数据。请先复制未保存的内容，关闭编辑窗口后再更新。<button type="button" id="cloud-reload">更新数据</button></aside>`);
replace(1348,1348,`      <button type="button" class="sidebar-footer" id="cloud-status"><i aria-hidden="true"></i><span aria-live="polite">正在连接…</span></button>`);
replace(1372,1376,`(async function(){
'use strict';
try {
/* CLOUD_CLIENT */
`);
replace(1829,1830);
replace(1836,1838);
replace(1842,1845);
replace(1958,1984);
replace(3029,3029,'await (async function(){');
replace(3034,3035);
replace(3183,3183,"  const selectedOwnerKey = 'ys-summary-owner:'+cloud.actor;");
replace(3211,3270);
replace(3378,3402,'  function defaultSystemUsers(){return cloud.people}');
replace(3414,3419);
replace(3427,3429,'        version:item.version, hasPassword:item.hasPassword===true,');
replace(3439,3439);
replace(3456,3456,"    if (!real) throw new Error('会话已过期，请重新登录。');");
replace(3469,3469,lines[3469]+"\n    if(previewUserId)return false;");
replace(3538,3631);
replace(3636,3637);
replace(3645,3702,'/* ONLINE_WORKSPACE */');
replace(3716,3721,`    return {sales:tableRecords('sales'),retail:tableRecords('retail'),shipments:tableRecords('shipments')};`);
sub(3846,"subtitle, chooser","[subtitle,!['sales','ar','shipping'].every(canAccessView)&&'仅汇总已获授权的业务模块'].filter(Boolean).join('　·　'), chooser");
sub(5184,"'核对导入范围和金额口径。'","'核对导入范围和金额口径。',authenticatedUser()?.builtIn&&!previewUserId?'<button type=\"button\" class=\"button\" data-original-files>原始归档</button>':''");
replace(5190,5190,'      <li>导入和修改保存至服务器，其他员工会按权限收到更新。看板及 CSV 使用最新数据，来源核对使用工作簿导入时的数据。</li>');
sub(4521,'canEditShipmentField(key)',"!['qty','freight'].includes(key) && canEditShipmentField(key)");
replace(4534,4537);
sub(3095,"'qty','freight',",'');
sub(5151,'当前浏览器保存的是先前导入的版本','服务器保存的是先前导入的版本');
sub(5376,'密码留空即可保留原密码。',"${user.hasPassword?'密码留空将保留原密码。':'请先为该员工设置线上密码。'}");
sub(5384,'用于登录，例如 houli 或 侯丽','输入员工的登录账号');
sub(5386,"editing ? '重置登录密码（留空不改）'","editing && user?.hasPassword ? '重置登录密码（留空不改）'");
sub(5386,"editing ? '' : ' required'","editing && user?.hasPassword ? '' : ' required'");
sub(5386,"editing ? '留空保持原密码'","editing && user?.hasPassword ? '留空保持原密码'");
replace(5567,5567,lines[5567].replace('if (!isAdminSession()', 'if (previewUserId || !isAdminSession()'));
replace(5604,5611);
replace(5619,5621,'        version: user?.version,');
replace(5633,5634,`        const result=await cloud.call('/api/person',{person:nextUser,create:!editing,password:newPwd});
        cloud.people=result.people;
        systemUsers=normalizeSystemUsers(cloud.people);
        form.elements.password.value='';`);
sub(5637,'render();','render(); void syncNow();');
replace(5640,5641,`      } catch(error) {
        errorBox.textContent=error.message;`);
replace(5662,5663,`    const add=previewUserId?'':'<button type="button" class="button primary" data-settings-add>＋ 添加员工</button>';
    const tools='<div class="cloud-tools">'+(previewUserId?'':'<button type="button" class="button" data-online-history>操作记录</button>')+(employees.length?add:'')+'</div>';
    const head=heading('员工管理','点击员工姓名，设置登录密码、模块权限和数据范围。',tools);`);
replace(5661,5661,`    const pending=employees.filter(user=>user.enabled&&!user.hasPassword).length;
    const enabled=employees.filter(user=>user.enabled&&user.hasPassword).length;`);
sub(5674,'${user.enabled}',"${user.enabled&&!user.hasPassword?'pending':user.enabled}");
sub(5684,"user.enabled ? '已启用' : '已停用'","!user.enabled ? '已停用' : user.hasPassword ? '已启用' : '待设置密码'");
sub(5686,'>设置权限</button>',">${current?'修改密码':user.hasPassword?'设置权限':'设置密码'}</button>");
replace(5696,5696,lines[5696]+'\n            ${pending?`<button type="button" data-employee-status="pending" aria-pressed="false">待设置密码 ${pending}</button>`:""}');
sub(5697,'employees.length - enabled','employees.length - enabled - pending');
sub(5687,'user.enabled && !current','authenticatedUser()?.builtIn && !previewUserId && user.enabled && !current');
replace(5745,5796,'    return renderEmployees();');
replace(5820,5820);
replace(5823,5833,`      const save=form.querySelector('button[type=submit]');
      save.disabled=true;
      try {
        await cloud.call('/api/password',{oldPwd,newPwd});
        form.reset();settingsDialog.close();settingsDialog.textContent='';render();
        toast('登录密码已更新，其他设备需重新登录。');
      } catch(error) { err.textContent=error.message;save.disabled=false }`);
replace(5840,5840,`    if(previewUserId||user?.builtIn)return;
    if(user?.id===loggedInUserId){openChangePasswordDialog();return}
    if(!authenticatedUser()?.builtIn&&user?.modulePerms?.settings?.view){toast('该员工的权限需由管理员设置。');return}`);
replace(5846,5882);
sub(6482,'Math.min(0,...latest.map(record => record.n))-1','-Date.now()');
replace(6739,6739,'        const id = crypto.randomUUID();');
replace(7004,7004,"          await localWrite('sources',next);");
replace(7006,7008,`        } catch(error) {
          outcome.push(['服务器',error.message,true]);log('');delete importer.dataset.busy;
          close.disabled=submit.disabled=form.elements.files.disabled=false;return;
        }`);
replace(7174,7175,`    else if ('onlineHistory' in action) showHistory();
    else if ('originalFiles' in action) downloadArchive();`);
replace(7234,7252,"    if (control.id === 'overview-period') {");
replace(7308,7327);
replace(7331,7463,`  await applyWorkspace();
  $('#cloud-status').addEventListener('click',()=>syncNow(true));
  $('#cloud-reload').addEventListener('click',()=>syncNow(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncNow()});
  window.addEventListener('online',()=>syncNow());
  window.addEventListener('offline',()=>cloud.mark('网络已断开','warning'));
  setInterval(()=>syncNow(),12000);`);
replace(7495,7495,`})();
} catch(e) {
 document.body.classList.add('is-locked');
 document.getElementById('auth-gate').hidden=false;
 document.getElementById('boot-message').textContent='工作台加载失败，请检查网络后重试。';
 document.getElementById('boot-retry').hidden=false;
 console.error('Unable to load workspace',e);
}
})();`);
let html=lines.join('\n').trim().replace(/ data-(?:page-node-id|pnid-children)="[^"]*"/g,'').replace(/<!--pnid:[^>]*-->/g,'').replace(/\n{3,}/g,'\n\n')
.replaceAll('minlength="4" maxlength="64"','minlength="8" maxlength="128"')
.replaceAll('newPwd.length < 4','newPwd.length < 8').replaceAll('至少 4 位','至少 8 位').replaceAll('至少需要 4 位','至少需要 8 位')
.replaceAll('浏览器存储不可用','未能同步到服务器').replaceAll('请检查浏览器本地存储','请检查网络连接').replaceAll('本机存储','服务器')
.replaceAll('本机','服务器').replaceAll('本地添加','员工添加').replaceAll('本地新建','新增').replaceAll('本地工作台','工作台').replaceAll('本地','线上');
assert(html.length<650000);
assert(!/123456<\/code>|indexedDB|passwordHash|passwordSalt|auth-login-form|data:application\/pdf;base64|[0-9]{11,}|dataUrl":"data:|https:\/\/alidocs\.dingtalk\.com/.test(html),'Check template for local data or secrets');
fs.writeFileSync('ui/workbench.html',html+'\n');
console.log('Template bytes',Buffer.byteLength(html));
