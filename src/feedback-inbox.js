const columns='id,location_id,message,status,created_at,admin_response,review_version';
const key='vjti-feedback';
const pageSize=20;
const statuses=['pending','reviewed','resolved'];

export function mountFeedbackInbox({account,api,cloud,read,save,byId}) {
  const $=id=>document.getElementById(id);
  const dialog=$('reports-dialog'), list=$('reports-list'), status=$('reports-status');
  const filter=$('reports-filter'), next=$('reports-next'), previous=$('reports-previous');
  let offset=0, generation=0;

  function demoRows(){
    return read(key,[]).map((row,index)=>({
      status:'pending',admin_response:'',review_version:0,...row,index
    }));
  }

  async function update(row,patch){
    await account.requireAdmin();
    if(cloud){
      const query=new URLSearchParams({select:columns,id:'eq.'+row.id,review_version:'eq.'+row.review_version});
      const result=await api('feedback?'+query,{
        method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)
      });
      if(!Array.isArray(result)||result.length!==1)throw new Error('Conflict');
      return result[0];
    } else {
      const rows=demoRows(), current=rows[row.index];
      if(!current || current.created_at!==row.created_at || current.review_version!==row.review_version)throw new Error('Conflict');
      Object.assign(current,patch,{review_version:row.review_version+1});
      if(!save(key,rows.map(({index,...report})=>report)))throw new Error('Storage unavailable');
      return current;
    }
  }

  function card(row,request){
    const form=document.createElement('form');
    form.className='request-card';
    const heading=document.createElement('h3');
    heading.textContent=row.location_id ? byId(row.location_id)?.name ?? 'Unavailable location' : 'General campus feedback';
    const date=document.createElement('p');
    date.className='muted';
    date.textContent=new Date(row.created_at).toLocaleString();
    const message=document.createElement('p');
    message.textContent=row.message;
    const label=document.createElement('label'), responseLabel=document.createElement('label');
    label.className=responseLabel.className='field';
    label.textContent='Status';
    responseLabel.textContent='Internal response (administrators only)';
    const select=document.createElement('select');
    for(const value of statuses) select.add(new Option(value[0].toUpperCase()+value.slice(1),value));
    select.value=row.status;
    const response=document.createElement('textarea');
    response.maxLength=2000;
    response.rows=2;
    response.value=row.admin_response;
    label.append(select);
    responseLabel.append(response);
    const submit=document.createElement('button');
    submit.type='submit';
    submit.className='text-button';
    submit.textContent='Save review';
    const result=document.createElement('p');
    result.setAttribute('role','status');
    form.append(heading,date,message,label,responseLabel,submit,result);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled || !account.state().admin || request!==generation)return;
      submit.disabled=select.disabled=response.disabled=true;
      try {
        const updated=await update(row,{status:select.value,admin_response:response.value.trim()});
        if(request!==generation)return;
        // Preserve drafts being edited on other cards in this view.
        if(filter.value && updated.status!==filter.value) {
          form.remove();
          if(!list.childElementCount)return await load('Review saved. ');
          status.textContent='Review saved. Refresh to refill this page.';
        } else {
          Object.assign(row,updated);
          result.textContent='Review saved.';
        }
      } catch {
        result.textContent='Could not save. Check your access or copy your response and refresh to see the latest review.';
      } finally { submit.disabled=select.disabled=response.disabled=false; }
    };
    return form;
  }

  async function load(prefix=''){
    const request=++generation;
    status.textContent='Loading feedback…';
    list.replaceChildren();
    next.disabled=previous.disabled=true;
    const selected=filter.value;
    try{
      await account.requireAdmin();
      const query=new URLSearchParams({select:columns,order:'created_at.desc,id.desc',limit:pageSize+1,offset});
      if(selected)query.set('status','eq.'+selected);
      const rows=cloud ? await api('feedback?'+query)
        : demoRows().reverse().filter(row=>!selected || row.status===selected).slice(offset,offset+pageSize+1);
      if(request!==generation || !dialog.open || !account.state().admin)return;
      if(!rows.length && offset){offset-=pageSize;return load(prefix);}
      const page=rows.slice(0,pageSize);
      list.replaceChildren(...page.map(row=>card(row,request)));
      status.textContent=prefix+(page.length ? 'Showing reports '+(offset+1)+'–'+(offset+page.length)+'.' : 'No reports in this view.');
      previous.disabled=offset===0;
      next.disabled=rows.length<=pageSize;
    }catch{
      if(request===generation)status.textContent='Unable to load feedback. Check your connection, administrator access and inbox migration, then refresh.';
    }
  }
  $('reports-open').onclick=()=>{
    if(!account.state().admin)return;
    offset=0;
    filter.value='pending';
    dialog.showModal();
    void load();
  };
  $('reports-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{generation++;list.replaceChildren();status.textContent='';});
  $('reports-refresh').onclick=()=>load();
  filter.onchange=()=>{offset=0;void load();};
  previous.onclick=()=>{offset-=pageSize;void load();};
  next.onclick=()=>{offset+=pageSize;void load();};
}
