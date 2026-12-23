import {closestCampusPin,loadCampusPins,maxCampusAccuracy,maxLandmarkDistance,requestCampusFix} from './landmark-estimates.js';
import {createCampusPreview,mapPoint,mountSuggestionPin} from './suggestion-pin.js';

const $=id=>document.getElementById(id);
const svgNS='http://www.w3.org/2000/svg';
export function mountLost({account,api,cloud,read,save,graph}){
  const dialog=$('lost-dialog'),list=$('items'),status=$('lost-status'),form=$('post-form');
  const mapPanel=$('lost-map-panel'),mapContainer=$('lost-map'),pinPanel=$('lost-pin-panel');
  const picker=mountSuggestionPin({panel:pinPanel,container:$('lost-pin-map'),hint:$('lost-pin-hint'),clear:$('lost-pin-clear'),getGraph:graph});
  const pinHint=$('lost-pin-hint'),pinGps=$('lost-pin-gps'),postStatus=$('lost-post-status');
  let items=[],claims=[],revision=0,pinRequest=0;
  pinGps.onclick=async()=>{
    if(!navigator.geolocation){
      pinHint.textContent='Location is unavailable. Place the pin manually.';
      return;
    }
    const request=++pinRequest;
    const before=picker.value();
    pinGps.disabled=true;
    pinHint.textContent='Looking for a nearby campus landmark…';
    try{
      const [{coords:fix},pins]=await Promise.all([requestCampusFix(),loadCampusPins()]);
      if(request!==pinRequest||!dialog.open||picker.value()!==before)return;
      const places=new Map(graph().locations.map(place=>[place.id,place]));
      const nearest=closestCampusPin(pins.filter(pin=>places.has(pin.id)),fix);
      if(fix.accuracy>maxCampusAccuracy||!nearest||nearest.distance>maxLandmarkDistance){
        pinHint.textContent='No reliable campus location from this fix (±'+Math.round(fix.accuracy)+' m). Place the pin manually.';
        return;
      }
      const place=places.get(nearest.point.id);
      picker.place(mapPoint(place.x,place.y),'Pin placed near '+place.name+'. Move it to the exact item location if needed.');
      const area=form.elements.namedItem('place');
      if(!area.value.trim())area.value=place.name;
      postStatus.textContent='';
    }catch(error){
      if(request===pinRequest&&dialog.open&&picker.value()===before)pinHint.textContent=error.code===1
        ? 'Location permission denied. Place the pin manually.'
        : 'Could not get a campus location. Place the pin manually.';
    }finally{if(request===pinRequest)pinGps.disabled=false;}
  };
  const mapItems=[];
  const markers=new Map();
  function resetPost(){
    pinRequest++;
    pinGps.disabled=false;
    postStatus.textContent='';
    form.reset();
    picker.reset();
    pinPanel.open=false;
    $('new-post').open=false;
  }
  function renderItemMap(){
    mapContainer.replaceChildren();
    markers.clear();
    if(!mapPanel.open)return;
    if(!mapItems.length){
      mapContainer.textContent='No pinned items match this view.';
      return;
    }
    const map=createCampusPreview(graph);
    map.setAttribute('aria-label','Campus map with reported item pins');
    for(const {item,point,card} of mapItems){
      const marker=document.createElementNS(svgNS,'g');
      marker.setAttribute('class','lost-map-marker');
      marker.setAttribute('role','button');
      marker.setAttribute('tabindex','0');
      marker.setAttribute('aria-label',item.kind+' · '+item.title);
      marker.setAttribute('transform',`translate(${point.map_x},${point.map_y})`);
      const head=document.createElementNS(svgNS,'circle');
      head.setAttribute('r','15');
      const text=document.createElementNS(svgNS,'text');
      text.setAttribute('text-anchor','middle');
      text.setAttribute('y','5');
      text.textContent=item.kind==='Found'?'F':'L';
      marker.append(head,text);
      marker.addEventListener('click',()=>card.focus());
      marker.addEventListener('keydown',event=>{
        if(!['Enter',' '].includes(event.key))return;
        event.preventDefault();
        card.focus();
      });
      markers.set(item.id,marker);
      map.append(marker);
    }
    mapContainer.append(map);
  }
  mapPanel.addEventListener('toggle',()=>{
    if(!mapPanel.open||!mapContainer.childNodes.length)renderItemMap();
  });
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
    mapItems.length=0;
    renderItemMap();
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
    }catch{
      if(dialog.open&&account.state().user?.id===owner){
        const output=form.contains(button)?postStatus:status;
        output.textContent=form.contains(button)&&cloud
          ? 'Could not save the pinned item. Check the connection and item-pin migration. Your draft is still here.'
          : 'Could not save. Check your access and connection or refresh the listing.';
      }
    }
    finally{button.disabled=false;}
  }
  function render(){
    const {user,admin}=account.state();
    if(!user)return;
    list.replaceChildren();
    mapItems.length=0;
    const q=$('lost-search').value.toLowerCase().trim(),type=$('lost-filter').value;
    for(const item of items){
      if((type&&item.kind!==type)||![item.title,item.description,item.place].join(' ').toLowerCase().includes(q))continue;
      const mine=item.owner_id===user.id;
      const card=document.createElement('article');
      card.className='request-card';
      card.tabIndex=-1;
      function add(tag,text){
        const el=document.createElement(tag);
        el.textContent=text;
        card.append(el);
        return el;
      }
      add('h3',item.kind+' · '+item.title);
      add('p',[item.place,new Date(item.created_at).toLocaleDateString(),item.status,mine?'Your post':''].filter(Boolean).join(' · ')).className='muted';
      add('p',item.description);
      const point=mapPoint(item.map_x,item.map_y);
      if(point&&['pending','open'].includes(item.status)){
        mapItems.push({item,point,card});
        const show=add('button','Show pin on map');
        show.type='button';
        show.className='text-button';
        show.onclick=()=>{
          if(!mapPanel.open){mapPanel.open=true;renderItemMap();}
          markers.get(item.id)?.focus();
        };
      }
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
    renderItemMap();
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const data=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,value.trim()]));
    if(Object.values(data).some(value=>!value)){postStatus.textContent='Complete all item fields.';return;}
    const point=picker.value();
    if(!point){
      pinPanel.open=true;
      postStatus.textContent='Place an item pin before submitting.';
      pinPanel.querySelector('summary').focus();
      return;
    }
    postStatus.textContent='';
    Object.assign(data,point);
    submit(form.querySelector('button[type=submit]'),async()=>{
      if(cloud)await post('lost_items',data);
      else{
        const board=local();
        board.items.unshift({...data,id:crypto.randomUUID(),created_at:new Date().toISOString(),status:'pending',owner_id:account.state().user.id});
        store(board);
      }
      if(dialog.open)resetPost();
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
    revision++;items=[];claims=[];mapItems.length=0;list.replaceChildren();resetPost();
    mapPanel.open=false;
    renderItemMap();
    $('lost-search').value=$('lost-filter').value=status.textContent='';
  });
  $('lost-refresh').onclick=()=>load();
  $('lost-search').oninput=$('lost-filter').onchange=render;
}
