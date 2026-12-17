const $=id=>document.getElementById(id);
export function mountLost({account,api,cloud,read,save}){
  const dialog=$('lost-dialog'),list=$('items'),status=$('lost-status'),form=$('post-form');
  let items=[],claims=[],revision=0;
  const local=()=>read('vjti-demo-board',{items:[],claims:[]});
  function store(board){
    if(!save('vjti-demo-board',board))throw Error('Storage unavailable');
  }
  const post=(path,data)=>api(path,{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(data)});
  async function load(message=''){
    const generation=++revision;
    const {user,admin}=account.state();
    if(!user)return;
    list.replaceChildren();
    items=[];claims=[];
    status.textContent='Loading listings…';
    try{
      const board=local();
      const [records,replies]=cloud?await Promise.all([
        api('lost_items?order=created_at.desc'),api('item_claims?order=created_at.desc')
      ]):[board.items.filter(n=>admin||n.status==='open'||n.owner_id===user.id),
        board.claims.filter(c=>admin||c.claimant_id===user.id||board.items.some(n=>n.id===c.item_id&&n.owner_id===user.id))];
      if(!dialog.open||generation!==revision||account.state().user?.id!==user.id)return;
      items=records;claims=replies;
      status.textContent=message;
      render();
    }catch{
      if(generation===revision)status.textContent=message+' Unable to load listings. Check the connection and lost-and-found migration.';
    }
  }
  async function submit(button,action,message){
    if(button.disabled)return;
    button.disabled=true;
    const owner=account.state().user?.id;
    try{
      await action();
      if(dialog.open&&account.state().user?.id===owner)await load(message);
    }catch{status.textContent='Could not save. Check your access and connection or refresh the listing.';}
    finally{button.disabled=false;}
  }
  function render(){
    const {user,admin}=account.state();
    if(!user)return;
    list.replaceChildren();
    const q=$('lost-search').value.toLowerCase().trim(),type=$('lost-filter').value;
    for(const item of items){
      if((type&&item.kind!==type)||![item.title,item.description,item.place].join(' ').toLowerCase().includes(q))continue;
      const mine=item.owner_id===user.id;
      const card=document.createElement('article');
      card.className='request-card';
      function add(tag,text){
        const el=document.createElement(tag);
        el.textContent=text;
        card.append(el);
        return el;
      }
      add('h3',item.kind+' · '+item.title);
      add('p',[item.place,new Date(item.created_at).toLocaleDateString(),item.status,mine?'Your post':''].filter(Boolean).join(' · ')).className='muted';
      add('p',item.description);
      const replies=claims.filter(c=>c.item_id===item.id);
      for(const reply of replies)add('p','Private response · '+reply.proof);
      function change(label,next){
        const button=add('button',label);
        button.className='text-button';
        button.onclick=()=>submit(button,async()=>{
          if(next!=='returned'||!mine)await account.requireAdmin();
          if(cloud)await api('rpc/change_lost_status',{method:'POST',body:JSON.stringify({p_id:item.id,p_status:next,p_previous:item.status})});
          else{
            const board=local();
            const record=board.items.find(n=>n.id===item.id&&n.status===item.status);
            if(!record)throw Error('Changed');
            record.status=next;
            store(board);
          }
        },'Listing updated.');
      }
      if(admin&&item.status==='pending')change('Approve','open');
      if(admin&&['pending','open'].includes(item.status))change('Hide listing','hidden');
      if(item.status==='open'&&(mine||admin))change('Confirm returned','returned');
      if(item.status==='open'&&!mine&&!replies.some(c=>c.claimant_id===user.id)){
        const label=add('label','Private proof or match details for the poster and administrators');
        label.className='field';
        const proof=document.createElement('textarea');
        proof.maxLength=600;
        proof.placeholder='Describe a unique feature and how to meet on campus. Omit IDs and passwords.';
        label.append(proof);
        const send=add('button',item.kind==='Found'?'Submit claim':'Report a match');
        send.className='text-button';
        send.onclick=()=>{
          const data={item_id:item.id,proof:proof.value.trim()};
          if(data.proof.length<10){status.textContent='Enter at least 10 characters.';proof.focus();return;}
          submit(send,async()=>{
            if(cloud)await post('item_claims',data);
            else{
              const board=local();
              if(!board.items.some(n=>n.id===item.id&&n.status==='open')||board.claims.some(c=>c.item_id===item.id&&c.claimant_id===user.id))throw Error('Changed');
              board.claims.push({...data,claimant_id:user.id});
              store(board);
            }
          },'Response recorded.');
        };
      }
      list.append(card);
    }
    if(!list.childElementCount)list.textContent='No matching listings.';
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const data=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,value.trim()]));
    if(Object.values(data).some(value=>!value)){status.textContent='Complete all item fields.';return;}
    submit(form.querySelector('button'),async()=>{
      if(cloud)await post('lost_items',data);
      else{
        const board=local();
        board.items.unshift({...data,id:crypto.randomUUID(),created_at:new Date().toISOString(),status:'pending',owner_id:account.state().user.id});
        store(board);
      }
      form.reset();
      $('new-post').open=false;
    },'Submitted for administrator review.');
  };
  $('lost-open').onclick=()=>{
    if(!account.state().user){$('login-open').onclick();$('login-result').textContent='Sign in to access Lost and found.';return;}
    dialog.dataset.admin=String(account.state().admin);
    $('lost-note').textContent=(cloud?'Signed-in members can see approved listings. ':'Demo only. All records stay in this browser. ')+
      'Keep personal details off public posts. Verify ownership before handing over an item.';
    dialog.showModal();
    void load();
  };
  dialog.addEventListener('close',()=>{
    revision++;items=[];claims=[];list.replaceChildren();form.reset();$('new-post').open=false;
    $('lost-search').value=$('lost-filter').value=status.textContent='';
  });
  $('lost-refresh').onclick=()=>load();
  $('lost-search').oninput=$('lost-filter').onchange=render;
}
