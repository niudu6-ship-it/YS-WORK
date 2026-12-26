  const fieldPrefsKey='ys-table-fields:'+cloud.actor;
  function readLocalChanges(key,empty){return Promise.resolve(cloud.read(key,empty))}
  function localWrite(key,value){return updateLocalChanges(key,{},()=>value)}
  async function updateLocalChanges(key,empty,change){
    if(key===arFieldsKey){
      const next=change(structuredClone(arFieldPreferences));
      try{localStorage.setItem(fieldPrefsKey,JSON.stringify(next))}catch{}
      return next
    }
    return cloud.update(key,empty,change)
  }
  function hideAuthGate(){
    document.getElementById('auth-gate').hidden=true;
    document.body.classList.remove('is-locked')
  }
  function showAuthGate(){location.replace('/')}
  async function logoutUser(){
    try{await cloud.queue;await cloud.call('/api/logout',{});document.body.classList.add('is-locked');location.replace('/')}
    catch(e){toast(e.message)}
  }
  async function applyWorkspace(){
    const d=cloud.docs;
    sources=d.sources;data=model.collect(sources);
    notes=d.notes||{};shippingCategories=d.shippingCategories||[];
    shipmentOwners=d.shipmentOwners||[];shipmentVehicles=d.shipmentVehicles||[];
    salesAccounts=d.salesAccounts||[];
    summaryFolders=d.projectSummaryFolders||[];summaryAttachments=d.projectSummaryAttachments||{};
    receivableEdits=d.receivableEdits||{};newReceivables=d.newReceivables||[];deletedReceivables=d.deletedReceivables||{};
    arFieldPreferences={};
    try{arFieldPreferences=JSON.parse(localStorage.getItem(fieldPrefsKey)||'{}')}catch{arFieldPreferences={}}
    summaryFileTextCache.clear();
    summaryEditor=null;
    systemUsers=normalizeSystemUsers(cloud.people);
    loggedInUserId=cloud.actor;
    previewUserId=cloud.preview||null;
    if(!authenticatedUser())throw Error('工作台账号不可用，请重新登录。');
    if(state.categoryId&&!shippingCategories.some(c=>c.id===state.categoryId))state.categoryId=null;
    await procurement.load();
    if(!canAccessView(state.view))state.dataset=null;
    if(procurement.currentProduct()&&canAccessView('purchase'))renderProductRoute();
    else render()
  }
  function isEditing(){
    return cloud.pending||settingsEditor||summaryEditor||shipmentPicker||document.querySelector('dialog[open],[data-busy="true"]')||
      document.activeElement?.matches('input,select,textarea,[contenteditable=true]')||document.querySelector('#content [contenteditable=true]:focus')
  }
  async function syncNow(manual=false){
    if(cloud.checking||cloud.preview||(!manual&&document.hidden))return;
    cloud.checking=true;
    try{
      const info=await cloud.call('/api/revision');
      if(info.actor!==cloud.actor){location.replace('/');return}
      cloud.latest=info.revision;
      if(cloud.latest<=cloud.revision&&!cloud.conflict){
        cloud.saved();
        if(manual)toast('当前已是最新版本。');
        return
      }
      const current=cloud.revision;
      cloud.mark('有新版本，点击更新','warning');
      if(isEditing()){if(manual)toast('请先关闭编辑窗口，再更新数据。');return}
      const snapshot=await cloud.fetchState();
      if(isEditing()||current!==cloud.revision||cloud.preview||snapshot.revision<current)return;
      const wrap=$('.table-wrap',content),x=wrap?.scrollLeft,y=wrap?.scrollTop;
      cloud.accept(snapshot);
      await applyWorkspace();
      const next=$('.table-wrap',content);if(next&&wrap){next.scrollLeft=x;next.scrollTop=y}
      if(manual)toast('已更新到最新版本。')
    }catch(e){cloud.mark('连接中断，点击重试','warning');if(manual)toast(e.message)}
    finally{cloud.checking=false}
  }
  async function enterPreviewUser(userId){
    if(!authenticatedUser()?.builtIn||cloud.pending||cloud.checking)return;
    const preview=userId===cloud.actor?'':userId;
    try{
      const snapshot=await cloud.fetchState(preview);
      settingsEditor=null;state.selected=new Set();state.page=1;state.filters={};state.categoryId=null;
      cloud.accept(snapshot,preview);await applyWorkspace();
      if(preview)cloud.mark('正在预览员工权限','busy');
      toast(preview?'已进入只读预览。':'已返回管理员视角。')
    }catch(e){toast(e.message)}
  }
  async function showHistory(){
    if(!isAdminSession()||previewUserId)return;
    try{
      const rows=await cloud.call('/api/history');
      const who=id=>systemUsers.find(u=>u.id===id)?.name||'工作台用户';
      const lines=rows.map(e=>'<tr><td>'+escape(new Date(e.at_ms).toLocaleString('zh-CN',{hour12:false}))+'</td><td>'+escape(who(e.who))+'</td><td>'+escape(e.event)+'</td><td>'+escape(JSON.parse(e.details).revision??'—')+'</td></tr>').join('');
      settingsDialog.innerHTML='<div class="dialog-head"><h2 id="settings-dialog-title">近期操作记录</h2><button type="button" class="button">关闭</button></div><div class="dialog-body"><div class="table-wrap"><table><thead><tr><th>操作时间</th><th>操作人</th><th>操作内容</th><th>版本</th></tr></thead><tbody>'+lines+'</tbody></table></div></div>';
      settingsDialog.querySelector('button').onclick=()=>settingsDialog.close();
      settingsDialog.showModal()
    }catch(e){toast(e.message)}
  }
  async function downloadArchive(){
    if(!authenticatedUser()?.builtIn||previewUserId)return;
    try{
      const files=await cloud.call('/api/original-files');
      settingsDialog.innerHTML='<div class="dialog-head"><h2 id="settings-dialog-title">原始归档</h2><button type="button" class="button">关闭</button></div><div class="dialog-body" id="archive-files"></div>';
      for(const file of files){
        const a=document.createElement('a');
        a.download=file.name;a.href=file.dataUrl;a.textContent=file.name;a.className='text-button';
        a.style.cssText='display:block;overflow-wrap:anywhere;padding:12px 0';
        $('#archive-files',settingsDialog).appendChild(a)
      }
      settingsDialog.querySelector('button').onclick=()=>settingsDialog.close();
      settingsDialog.showModal()
    }catch(e){toast(e.message)}
  }
