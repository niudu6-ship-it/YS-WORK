// Entirely synthetic. Never load an operator's offline HTML, employee list or backups here.
export function exampleWorkspace() {
  const people = [
    { id:'admin', username:'admin', name:'测试管理员', role:'管理员', enabled:true },
    { id:'sample', username:'sample', name:'示例甲', role:'员工', enabled:true,
      dataScope:'self', modulePerms:{ shipping:{ view:true } } }
  ];
  const owners = ['示例甲','示例乙'];
  const shipments = owners.map((owner,i) => ({
    n:i+1, seq:i+1, owner, date:'2026-01-05', number:'DEMO-'+(i+1),
    project:'测试项目'+(i+1), qty:5+i, amount:100+i, status:'未填签单'
  }));
  const hidden = shipments[1];
  const key = JSON.stringify(['shipments',hidden.seq,hidden.project,hidden.date,hidden.number,'','']);
  const sampleFile = i => ({
    name:'example-'+i+'.txt', dataUrl:'data:text/plain;base64,'+Buffer.from('sample '+i).toString('base64')
  });
  const image = Buffer.from([0xff,0xd8,0xff,0xd9]); // Stand-in bytes for the range-read test.
  const docs = {
    sources:{
      shipping:{ kind:'shipping', file:'示例发货表', extras:{shippingYear:2026},
        sheets:{shipments:'发货明细'}, data:{shipments,issues:[],vehicles:[],expenses:[],outside:[]} },
      ar:{ kind:'ar', file:'示例应收表', extras:{}, sheets:{}, data:{receivable:[]} }
    },
    receivableEdits:{[key]:{shipmentRemark:'仅另一位负责人可见'}},
    newReceivables:[], deletedReceivables:{}, notes:{}, shippingCategories:[],
    shipmentOwners:owners, shipmentVehicles:[],
    projectSummaryFolders:owners.map((name,i)=>({id:'folder'+i,name})),
    projectSummaryAttachments:{folder0:[sampleFile(0)],folder1:[sampleFile(1)]},
    projectLinks:{}, procurement:{items:[],contacts:[],categories:[],productImages:{}},
    catalog:{}, images:{'images/example.jpg':['pack0',1,image.length]},
    originalFiles:[1,2,3,4].map(sampleFile)
  };
  const blobs = Object.fromEntries(Object.entries(docs).map(([key,value])=>[key,Buffer.from(JSON.stringify(value))]));
  blobs.pack0 = Buffer.concat([Buffer.from([0]),image,Buffer.from([0])]);
  return {people,docs,blobs};
}
