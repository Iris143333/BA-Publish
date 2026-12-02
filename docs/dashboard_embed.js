(()=>{
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const $=selector=>document.querySelector(selector);
  let views=null,loading=null,expanded=null,lastDetailTitle='';
  const body=()=>$('#detailBody');
  const title=()=>$('#detailTitle')?.textContent?.trim();
  const short=(value,max=25)=>value.length>max?value.slice(0,max-1)+'…':value;
  const load=()=>{if(views)return Promise.resolve(views);if(!loading)loading=fetch('./data/view_impact_index.json').then(response=>{if(!response.ok)throw Error(response.status);return response.json()}).then(index=>views=new Map(index.views.map(view=>[view.database_object_id,view]))).catch(error=>{loading=null;throw error});return loading};
  const candidate=dataset=>dataset.records.some(row=>row.mapping_status!=='HUMAN_CONFIRMED');
  const node=(kind,id,label,x,y)=>{const color={view:['#ecf7f3','#28765e'],dataset:['#f1e9ff','#7c3aed'],widget:['#fce7f3','#db2777'],report:['#ffedd5','#ea580c']}[kind],subtitle={view:'DATABASE VIEW',dataset:'FINEBI DATASET',widget:'DASHBOARD WIDGET',report:'DASHBOARD / REPORT'}[kind];return `<g class="dashboard-graph-node" role="button" tabindex="0" aria-label="${esc(label)}" data-dashboard-node="${esc(id)}" transform="translate(${x},${y})"><title>${esc(label)} · ${subtitle}</title><rect width="196" height="58" rx="9" fill="${color[0]}" stroke="${color[1]}" stroke-width="1.5" style="cursor:pointer"/><text x="12" y="22" font-size="12" font-weight="700" fill="#21384f">${esc(short(label))}</text><text x="12" y="43" font-size="10" fill="${color[1]}">${subtitle}</text></g>`};
  const edge=(from,to,color,dashed=false,label='')=>{const x1=from.x+(from.width||196),y1=from.y+(from.height||58)/2,x2=to.x,y2=to.y+29,path=`M${x1},${y1} C${x1+44},${y1} ${x2-44},${y2} ${x2},${y2}`;return `<g><path d="${path}" fill="none" stroke="${color}" stroke-width="${dashed?2:1.8}" ${dashed?'stroke-dasharray="7 5"':''} marker-end="url(#arrow)"/><title>${esc(label)}</title></g>`};
  const graphNodes=view=>{
    const byName=new Map();
    for(const row of view.datasets){
      const key=row.label||row.dataset_id;
      if(!byName.has(key))byName.set(key,{id:row.dataset_id,label:row.label,kind:'dataset',records:[],source:{widgets:[],directReports:[]}});
      const group=byName.get(key);
      group.records.push(row);
      group.source.widgets.push(...row.widgets);
      group.source.directReports.push(...(row.direct_reports||[]));
    }
    const datasets=[...byName.values()];
    const widgets=[...new Map(datasets.flatMap(dataset=>dataset.source.widgets.map(widget=>[widget.widget_id,{id:widget.widget_id,label:widget.label,kind:'widget'}]))).values()];
    const reportRows=datasets.flatMap(dataset=>[...dataset.source.directReports,...dataset.source.widgets.flatMap(widget=>widget.reports)]);
    const reports=[...new Map(reportRows.map(report=>[report.report_id,{id:report.report_id,label:report.label,kind:'report'}])).values()];
    return {datasets,widgets,reports};
  };
  const draw=()=>{
    const scene=$('#graphScene'); if(!scene)return;
    scene.querySelector('[data-dashboard-graph]')?.remove();
    if(!expanded||S.mode!=='lineage')return;
    const source=(S.graph?.nodes||[]).find(item=>item.id===expanded.objectId); if(!source)return;
    const all=(S.graph?.nodes||[]),maxX=Math.max(...all.map(item=>item.x+220)),baseX=maxX+90,baseY=Math.max(28,source.y-20),items=graphNodes(expanded.view);
    items.datasets.forEach((item,index)=>{item.x=baseX;item.y=baseY+index*90});
    items.widgets.forEach((item,index)=>{item.x=baseX+255;item.y=baseY+index*82});
    items.reports.forEach((item,index)=>{item.x=baseX+510;item.y=baseY+index*82});
    const byId=new Map([...items.datasets,...items.widgets,...items.reports].map(item=>[item.id,item]));
    const sourcePoint={x:source.x,y:source.y,width:NODE_W,height:NODE_H};
    const mappingEdges=items.datasets.map(dataset=>edge(sourcePoint,dataset,'#7c3aed',candidate(dataset),candidate(dataset)?'Dashboard mapping candidate: normalized exact name match':'Human-confirmed Dashboard mapping')).join('');
    const paths=new Map();
    const addPath=(from,to,color,label,dashed=false)=>paths.set(JSON.stringify([from.id,to.id]),edge(from,to,color,dashed,label));
    for(const dataset of items.datasets){
      for(const report of dataset.source.directReports){
        addPath(dataset,byId.get(report.report_id),'#ea580c','Dataset → 报表：导出未提供组件 · '+report.label,true);
      }
      for(const widget of dataset.source.widgets){
        addPath(dataset,byId.get(widget.widget_id),'#db2777','Dataset → Widget: '+widget.label);
        for(const report of widget.reports){
          addPath(byId.get(widget.widget_id),byId.get(report.report_id),'#ea580c','Widget → Report: '+report.label);
        }
      }
    }
    const downstreamEdges=[...paths.values()].join('');
    const legend=`<g transform="translate(${baseX},${Math.max(12,baseY-24)})"><text font-size="12" font-weight="700" fill="#5b21b6">Dashboard 下游消费层</text><text x="150" font-size="10" fill="#6b7280">紫色虚线：待确认映射 · 橙色虚线：导出未提供组件</text></g>`;
    scene.insertAdjacentHTML('beforeend',`<g data-dashboard-graph>${legend}${mappingEdges}${downstreamEdges}${items.datasets.map(item=>node('dataset',item.id,item.label,item.x,item.y)).join('')}${items.widgets.map(item=>node('widget',item.id,item.label,item.x,item.y)).join('')}${items.reports.map(item=>node('report',item.id,item.label,item.x,item.y)).join('')}</g>`);
    expanded.bounds={minX:Math.min(...all.map(item=>item.x),source.x),minY:Math.min(...all.map(item=>item.y),baseY),maxX:baseX+706,maxY:Math.max(...all.map(item=>item.y+70),baseY+Math.max(items.datasets.length*90,items.widgets.length*82,items.reports.length*82,1))};
  };
  const fitExpanded=(b=expanded?.bounds)=>{if(!b)return;const r=$('#graphViewport').getBoundingClientRect(),pad=34,width=Math.max(1,b.maxX-b.minX),height=Math.max(1,b.maxY-b.minY);S.zoom=Math.max(.2,Math.min(.88,(r.width-pad*2)/width,(r.height-pad*2)/height));S.panX=(r.width-width*S.zoom)/2-b.minX*S.zoom;S.panY=(r.height-height*S.zoom)/2-b.minY*S.zoom;transform()};
  const fitSql=fit;
  fit=()=>S.mode==='lineage'&&$('#graphScene').querySelector('[data-dashboard-graph]')&&expanded?.bounds?fitExpanded():fitSql();

  function showDashboardNode(id){
    if(!expanded)return;
    const items=graphNodes(expanded.view);
    const item=[...items.datasets,...items.widgets,...items.reports].find(node=>node.id===id);
    if(!item)return;
    const records=item.records||expanded.view.datasets;
    const rows=records.flatMap(dataset=>{
      const paths=dataset.widgets.flatMap(widget=>{
        if(item.kind==='widget'&&widget.widget_id!==id)return [];
        const reports=widget.reports.filter(report=>item.kind!=='report'||report.report_id===id);
        if(item.kind==='report'&&!reports.length)return [];
        return [widget.label+' → '+(reports.map(report=>report.label).join('、')||'未记录所属报表')];
      });
      if(item.kind!=='widget'){
        for(const report of dataset.direct_reports||[]){
          if(item.kind==='dataset'||report.report_id===id)paths.push(report.label+'（导出未提供组件）');
        }
      }
      if(!item.records&&!paths.length)return [];
      const status=dataset.mapping_status==='HUMAN_CONFIRMED'?'已人工确认':'名称匹配候选';
      const originalName=dataset.original_label?'<p>FineBI 原名称：'+esc(dataset.original_label)+'</p>':'';
      return ['<p><strong>'+esc(dataset.label)+'</strong> · '+status+'</p><details><summary>FineBI 来源记录</summary>'+originalName+'<code>'+esc(dataset.dataset_id.split('::').pop())+'</code></details>'
        +(paths.length?'<ul>'+paths.map(path=>'<li>'+esc(path)+'</li>').join('')+'</ul>':'<p>当前导出未记录下游组件。</p>')];
    });
    if(S.collapsed.right)setSideCollapsed('right',false);
    const panel=body();
    panel.querySelector('[data-dashboard-node-detail]')?.remove();
    const details='<section class="detail-section dashboard-impact" data-dashboard-node-detail><h3>'+esc(item.label)+'</h3>'+rows.join('')+'</section>';
    const controlBox=panel.querySelector('[data-dashboard-control]');
    if(controlBox)controlBox.insertAdjacentHTML('afterend',details);
    else panel.insertAdjacentHTML('afterbegin',details);
    panel.scrollTop=0;
  }
  function control(){
    const panel=body();
    if(!panel||panel.querySelector('[data-dashboard-control]'))return;
    if(S.mode!=='lineage'||S.view==='terminal'||$('#detailEyebrow').textContent!=='对象详情')return;
    const objectId=title();
    const open=expanded?.objectId===objectId;
    const box=document.createElement('section');
    box.className='detail-section dashboard-impact-control';
    box.dataset.dashboardControl='';
    const button=document.createElement('button');
    button.type='button';
    button.textContent=open?'收起 Dashboard 血缘':'展开 Dashboard 血缘到画布';
    const message=document.createElement('p');
    message.setAttribute('role','status');
    box.append(button,message);
    panel.prepend(box);
    button.onclick=async()=>{
      if(open){
        expanded=null;
        panel.querySelector('[data-dashboard-node-detail]')?.remove();
        draw();
        fit();
        box.remove();
        control();
        return;
      }
      button.disabled=true;
      message.textContent='正在加载 Dashboard 血缘…';
      try{
        const view=(await load()).get(objectId);
        if(!box.isConnected||title()!==objectId||S.mode!=='lineage'||S.view==='terminal')return;
        if(!view?.datasets.length){
          message.textContent='当前导出中没有此对象的 Dashboard 消费路径。';
          return;
        }
        expanded={objectId,view,bounds:null};
        draw();
        fit();
        box.remove();
        control();
      }catch{
        message.textContent='加载失败，请重试。';
      }finally{
        button.disabled=false;
      }
    };
  }
  const onDetail=()=>{const current=title();if(current!==lastDetailTitle){lastDetailTitle=current;if(expanded&&(current!==expanded.objectId||S.mode!=='lineage'||S.view==='terminal')){expanded=null;draw()}}queueMicrotask(control)};
  const observe=()=>{const panel=body(),scene=$('#graphScene');if(!panel||!scene)return;new MutationObserver(onDetail).observe(panel,{childList:true,subtree:true});new MutationObserver(()=>{if(expanded&&!scene.querySelector('[data-dashboard-graph]'))draw()}).observe(scene,{childList:true});onDetail()};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observe);else observe();
  const scene=$('#graphScene');
  scene.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='touch'&&event.target.closest('[data-dashboard-node]'))event.stopPropagation();
  });
  function activateNode(event){
    const target=event.target.closest('[data-dashboard-node]');
    if(!target)return;
    event.preventDefault();
    event.stopPropagation();
    if(reverse)showReverseNode(target.dataset.dashboardNode);
    else showDashboardNode(target.dataset.dashboardNode);
  }
  scene.addEventListener('click',activateNode);
  scene.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')activateNode(event)});

  function indexDashboardReports(model){
    const nodes=new Map(model.nodes.map(row=>[row.node_id,row]));
    const mappings=new Map(), reports=new Map();
    for(const row of model.nodes){
      if(row.node_type==='DASHBOARD_REPORT')reports.set(row.node_id,{id:row.node_id,label:row.label,paths:[]});
    }
    for(const edge of model.relationships){
      if(edge.edge_type==='DATABASE_OBJECT_TO_DASHBOARD_DATASET')mappings.set(edge.target_node_id,edge);
    }
    function attach(reportId,datasetId,widgetId){
      const report=reports.get(reportId),dataset=nodes.get(datasetId),widget=nodes.get(widgetId);
      if(!report||!dataset)return;
      report.paths.push({dataset,widget,mapping:mappings.get(datasetId)});
    }
    for(const edge of model.relationships){
      if(edge.edge_type==='DATASET_TO_REPORT'){
        attach(edge.target_node_id,edge.source_node_id);
      }else if(edge.edge_type==='DATASET_TO_WIDGET'){
        const reportIds=new Set(edge.evidence.map(row=>row.report_id).filter(Boolean));
        for(const reportId of reportIds)attach('DASHBOARD_REPORT::'+reportId,edge.source_node_id,edge.target_node_id);
      }
    }
    return [...reports.values()].sort((a,b)=>a.label.localeCompare(b.label));
  }

  let reverse, reportIndex;
  const loadReports=()=>reportIndex??=fetch('./data/dashboard_model.json')
    .then(response=>{
      if(!response.ok)throw Error(response.status);
      return response.json();
    })
    .then(indexDashboardReports)
    .catch(error=>{reportIndex=null;throw error});

  const category=document.createElement('select');
  const reportSearch=document.createElement('input');
  const reportResults=document.createElement('div');
  const sqlSearch=$('#search');
  const searchWrap=sqlSearch.parentElement;
  category.className='dashboard-search-category';
  category.setAttribute('aria-label','搜索类别');
  category.add(new Option('数据库','database'));
  category.add(new Option('Dashboard','dashboard'));
  searchWrap.classList.add('dashboard-search-wrap');
  reportSearch.type='search';
  reportSearch.autocomplete='off';
  reportSearch.placeholder='搜索 Dashboard 报表…';
  reportSearch.setAttribute('aria-label','搜索 Dashboard 报表');
  reportResults.className='search-results dashboard-search-results';
  reportSearch.hidden=reportResults.hidden=true;
  sqlSearch.before(category);
  sqlSearch.after(reportSearch,reportResults);

  function setSearchType(){
    const dashboard=category.value==='dashboard';
    sqlSearch.hidden=dashboard;
    $('#results').classList.add('hidden');
    reportSearch.hidden=!dashboard;
    reportResults.hidden=true;
  }

  function leaveReverse(restore){
    if(!reverse)return;
    reverse=null;
    category.value='database';
    setSearchType();
    if(!restore)return;
    render(true);
    if(S.center)showNode(S.center);
    else{
      $('#detailEyebrow').textContent='节点详情';
      $('#detailTitle').textContent='选择一个节点';
      body().innerHTML='';
    }
  }

  async function listReports(){
    reportResults.hidden=false;
    reportResults.textContent='正在加载 Dashboard…';
    try{
      const all=await loadReports();
      if(category.value!=='dashboard'||reportResults.hidden)return;
      const query=reportSearch.value.trim().toLowerCase();
      const matches=all.filter(report=>report.label.toLowerCase().includes(query));
      reportResults.replaceChildren(...matches.map(report=>{
        const button=document.createElement('button');
        button.type='button';
        button.className='search-item';
        button.textContent=report.label;
        button.addEventListener('click',()=>openReport(report));
        return button;
      }));
      if(!matches.length)reportResults.textContent='没有匹配的 Dashboard';
    }catch{
      reportResults.textContent='Dashboard 加载失败，重新聚焦搜索框可重试。';
    }
  }
  category.addEventListener('change',()=>{
    setSearchType();
    if(category.value==='dashboard')reportSearch.focus();
    else {leaveReverse(true);sqlSearch.focus();}
  });
  reportSearch.addEventListener('focus',listReports);
  reportSearch.addEventListener('click',()=>{if(reportResults.hidden)listReports();});
  reportSearch.addEventListener('input',listReports);
  reportSearch.addEventListener('keydown',event=>{
    if(event.key==='Escape')reportResults.hidden=true;
    if(!reportResults.hidden&&event.key==='Enter')reportResults.querySelector('button')?.click();
    if(!reportResults.hidden&&event.key==='ArrowDown')reportResults.querySelector('button')?.focus();
  });
  document.addEventListener('click',event=>{
    if(!searchWrap.contains(event.target))reportResults.hidden=true;
  });

  function openReport(report){
    if(!S.meta){
      reportResults.textContent='数据库元数据正在加载，请稍后重试。';
      return;
    }
    if(S.mode!=='lineage')setMode('lineage');
    expanded=null;
    const columns=[new Map(),new Map(),new Map(),new Map()];
    const edges=new Map();
    function put(column,kind,id,label){
      if(!columns[column].has(id))columns[column].set(id,{id,label,kind});
      return columns[column].get(id);
    }
    function link(from,to,color,dashed,label){
      const key=JSON.stringify([from.id,to.id]);
      const previous=edges.get(key);
      edges.set(key,{from,to,color,dashed:dashed||Boolean(previous?.dashed),label});
    }
    const dashboard=put(3,'report',report.id,report.label);
    for(const {dataset,widget,mapping} of report.paths){
      const viewId=mapping?.source_node_id;
      const name=mapping?.dataset_display_name||dataset.label;
      const datasetId='dataset-group:'+JSON.stringify([viewId||null,name]);
      const source=put(1,'dataset',datasetId,name);
      if(viewId){
        const view=put(0,'view',viewId,viewId);
        link(view,source,'#7c3aed',mapping.mapping_status!=='HUMAN_CONFIRMED','View → Dataset');
      }
      if(widget){
        const component=put(2,'widget',widget.node_id,widget.label);
        link(source,component,'#db2777',false,'Dataset → 组件');
        link(component,dashboard,'#ea580c',false,'组件 → 报表');
      }else{
        link(source,dashboard,'#ea580c',true,'导出未提供组件');
      }
    }
    const maxRows=Math.max(...columns.map(column=>column.size));
    columns.forEach((column,index)=>{
      [...column.values()].forEach((item,row)=>{
        item.x=index*252;
        item.y=36+row*82+(maxRows-column.size)*41;
      });
    });
    const items=new Map(columns.flatMap(column=>[...column]));
    const arrows=Object.entries({purple:'#7c3aed',pink:'#db2777',orange:'#ea580c'}).map(([id,color])=>
      '<marker id="reverse-arrow-'+id+'" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10z" fill="'+color+'"/></marker>'
    ).join('');
    const lines=[...edges.values()].map(({from,to,color,dashed,label})=>
      edge(from,to,color,dashed,label).replace('url(#arrow)','url(#reverse-arrow-'+({'#7c3aed':'purple','#db2777':'pink','#ea580c':'orange'}[color])+')')
    ).join('');
    reverse={report,items,edges:[...edges.values()],bounds:{minX:columns[0].size?0:columns[1].size?252:756,minY:0,maxX:952,maxY:36+(maxRows-1)*82+58}};
    scene.innerHTML='<g data-dashboard-reverse><defs>'+arrows+'</defs>'+lines+
      [...items.values()].map(item=>node(item.kind,item.id,item.label,item.x,item.y)).join('')+'</g>';
    $('#emptyState').classList.add('hidden');
    $('#graphTitle').textContent='Dashboard 上游血缘';
    $('#graphHint').textContent='紫色虚线 · 名称匹配候选　橙色虚线 · 导出未提供组件';
    reportSearch.value=report.label;
    reportResults.hidden=true;
    showReverseNode(report.id);
    fit();
  }

  function showReverseNode(id){
    const item=reverse?.items.get(id);
    if(!item)return;
    if(S.collapsed.right)setSideCollapsed('right',false);
    $('#detailEyebrow').textContent={view:'数据库 View',dataset:'FineBI Dataset',widget:'组件',report:'Dashboard 报表'}[item.kind];
    $('#detailTitle').textContent=item.label;
    const rows=reverse.edges.filter(edge=>edge.from.id===id||edge.to.id===id);
    const panel=body();
    const relationshipList=rows.map(row=>{
      const other=row.from.id===id?row.to:row.from;
      const status=row.dashed?' · '+(row.color==='#7c3aed'?'名称匹配候选':'导出未提供组件'):'';
      return '<button type="button" class="source-card" data-reverse-related="'+esc(other.id)+'">'+esc(other.label+status)+'</button>';
    }).join('');
    panel.innerHTML=section('关联节点',relationshipList||'<p>当前导出没有可追溯的上游记录。</p>');
    panel.querySelectorAll('[data-reverse-related]').forEach(button=>{
      button.onclick=()=>showReverseNode(button.dataset.reverseRelated);
    });
    if(item.kind==='dataset'&&!rows.some(row=>row.from.kind==='view')){
      panel.insertAdjacentHTML('beforeend',section('数据库 View','<p>这个 Dataset 的数据库来源尚未映射。</p>'));
    }
    if(item.kind==='view'){
      if(!S.meta?.byId.has(item.id)){
        panel.insertAdjacentHTML('beforeend',section('SQL 上游','<p>当前数据库快照未收录此 View。</p>'));
        panel.scrollTop=0;
        return;
      }
      panel.insertAdjacentHTML('beforeend','<div class="node-actions"><button type="button" data-reverse-sql>查看 SQL 上游</button></div>');
      panel.querySelector('[data-reverse-sql]').onclick=()=>{
        leaveReverse(false);
        centerOn(item.id,{direction:'upstream'});
      };
    }
    panel.scrollTop=0;
  }

  const fitLineage=fit;
  fit=()=>{
    if(!reverse||!scene.querySelector('[data-dashboard-reverse]'))return fitLineage();
    fitExpanded(reverse.bounds);
  };
  new MutationObserver(()=>{
    if(reverse&&!scene.querySelector('[data-dashboard-reverse]'))leaveReverse(false);
  }).observe(scene,{childList:true});
})();
