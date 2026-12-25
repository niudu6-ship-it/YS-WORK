// No account secrets or ledger records are persisted by the browser.
const cloud = {
  pending:0, queue:Promise.resolve(), preview:'', checking:false, latest:0, failed:false, conflict:false,
  async call(path,body) {
    let r, data;
    try{
      const headers={'x-ys-action':'1','content-type':'application/json'};
      if(this.actor)headers['x-ys-actor']=this.actor;
      r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers,body:body===undefined?undefined:JSON.stringify(body)});
      data=await r.json()
    }catch{
      this.failed=true;this.mark('连接中断，点击重试','warning');
      throw new Error('暂时无法连接服务器，请检查网络后重试。')
    }
    if(r.status===401){
      document.body.classList.add('is-locked');
      location.replace('/');
      throw new Error('登录已过期，请重新登录。')
    }
    if(!r.ok){
      if(r.status===409&&path==='/api/change'){
        this.conflict=true;
        this.mark('有新版本，点击更新','warning');
        const notice=document.querySelector('#cloud-alert');
        if(notice)notice.hidden=false
      }
      throw new Error(data.error||'服务器未接受修改。')
    }
    this.failed=false;return data
  },
  mark(message,kind='ok'){
    const el=document.querySelector('#cloud-status');
    if(!el)return;
    el.dataset.kind=kind;
    el.querySelector('span').textContent=message;
    el.title=this.updated?'最后更新于 '+new Date(this.updated).toLocaleString('zh-CN')+'，点击检查同步状态':'检查同步状态'
  },
  saved(){
    if(this.conflict||this.latest>this.revision)this.mark('有新版本，点击更新','warning');
    else this.mark('已同步至服务器')
  },
  async fetchState(preview=''){
    const snapshot=await this.call('/api/state'+(preview?'?preview='+encodeURIComponent(preview):''));
    if(this.actor&&snapshot.actor!==this.actor){location.replace('/');throw new Error('登录账号已变化。')}
    return snapshot
  },
  accept(snapshot,preview=''){
    Object.assign(this,snapshot,{preview,latest:snapshot.revision,conflict:false});
    const docs=snapshot.docs,c=docs.catalog||{};
    globalThis.WorkbenchSeed=docs.sources;
    globalThis.WorkbenchShipmentFolderTree=docs.projectSummaryFolders||[];
    globalThis.WorkbenchShipmentProjectFiles=docs.projectLinks||{};
    globalThis.WorkbenchRockCatalogs=c.WorkbenchRockCatalogs||{brands:[]};
    globalThis.WorkbenchKlaxCatalog=c.WorkbenchKlaxCatalog||{};
    globalThis.WorkbenchRockCatalogSets={klax:globalThis.WorkbenchKlaxCatalog,...(c.WorkbenchRockCatalogSets||{})};
    globalThis.WorkbenchProductImages=c.WorkbenchProductImages||{};
    document.querySelector('#cloud-alert').hidden=true;
    this.saved()
  },
  read(key,empty){return structuredClone(this.docs[key]??empty)},
  update(key,empty,change){
    if(this.preview)return Promise.reject(new Error('预览期间不可修改数据。'));
    this.pending++;
    const commit=async()=>{
      if(this.conflict)throw new Error('请先更新到最新版本。');
      const value=change(this.read(key,empty));
      this.mark('正在保存…','busy');
      let response;
      try{response=await this.call('/api/change',{key,value,revision:this.revision})}
      catch(e){this.mark(this.conflict?'有新版本，点击更新':'保存失败，点击检查','warning');throw e}
      this.docs[key]=structuredClone(value);
      this.revision=response.revision;
      this.updated=response.updated;
      this.saved();
      return value
    };
    const task=this.queue.then(commit).finally(()=>{this.pending--});
    this.queue=task.catch(()=>{});
    return task
  }
};
cloud.accept(await cloud.fetchState());
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
