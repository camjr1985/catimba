let sequence=0;
const controls=new WeakMap();
const text=value=>String(value??'').trim();

/** Qualification explanations live outside the numeric table. */
export function createStandingDetails(doc){
 const make=(tag,value,className)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;if(className)node.className=className;return node;};
 const element=make('section',undefined,'standing-details-panel');element.id=`standing-details-${++sequence}`;element.hidden=true;element.tabIndex=-1;element.setAttribute('tabindex','-1');element.setAttribute('role','region');
 const heading=make('h4');heading.id=element.id+'-title';element.setAttribute('aria-labelledby',heading.id);
 const close=make('button','Voltar à tabela','standing-details-close');close.type='button';
 const buttons=[];let active=null;
 function hide({focus=true}={}){element.hidden=true;delete element.dataset.standingDetailsKey;for(const button of buttons)button.setAttribute('aria-expanded','false');if(focus&&active?.isConnected!==false)active?.focus?.();active=null;}
 close.addEventListener('click',()=>hide());element.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();hide();}});
 function createButton({teamName,context='',paragraphs=[],tags=[],key}={}){
  const button=make('button','Detalhes','standing-details-button');button.type='button';button.dataset.standingDetailsKey=text(key)||`${text(teamName)} · ${text(context)}`;
  button.setAttribute('aria-label',`Detalhes da classificação de ${text(teamName)}${context?' · '+text(context):''}`);button.setAttribute('aria-controls',element.id);button.setAttribute('aria-expanded','false');buttons.push(button);
  const open=({focus=true}={})=>{
   active=button;for(const candidate of buttons)candidate.setAttribute('aria-expanded',String(candidate===button));
   heading.textContent=[text(teamName),text(context)].filter(Boolean).join(' · ');element.replaceChildren(heading);
   const labels=[...new Set(tags.map(text).filter(Boolean))];if(labels.length){const group=make('div',undefined,'standing-detail-tags');for(const label of labels)group.append(make('span',label,'standing-detail-tag'));element.append(group);}
   for(const paragraph of paragraphs.map(text).filter(Boolean))element.append(make('p',paragraph));
   element.append(close);element.hidden=false;element.dataset.standingDetailsKey=button.dataset.standingDetailsKey;if(focus)element.focus?.();
  };
  button.addEventListener('click',()=>{if(active===button&&!element.hidden)hide();else open();});controls.set(button,{open,element});return button;
 }
 return{element,createButton,close:hide};
}

export function captureStandingDetails(container){
 const panels=Array.from(container.querySelectorAll?.('.standing-details-panel')||[]),active=container.ownerDocument?.activeElement;
 const focusedPanel=panels.find(panel=>panel===active||panel.contains?.(active));
 return{open:panels.filter(panel=>!panel.hidden).map(panel=>panel.dataset.standingDetailsKey),focus:focusedPanel?{key:focusedPanel.dataset.standingDetailsKey,panel:true}:active?.dataset?.standingDetailsKey?{key:active.dataset.standingDetailsKey,panel:false}:null};
}
export function restoreStandingDetails(container,state){
 if(!state)return;const buttons=Array.from(container.querySelectorAll?.('.standing-details-button')||[]);
 for(const key of state.open||[]){const button=buttons.find(candidate=>candidate.dataset.standingDetailsKey===key);if(button)controls.get(button)?.open({focus:false});}
 const active=container.ownerDocument?.activeElement;if(!state.focus||active&&active!==container.ownerDocument?.body&&active.isConnected!==false)return;
 const button=buttons.find(candidate=>candidate.dataset.standingDetailsKey===state.focus.key);const target=state.focus.panel?controls.get(button)?.element:button;target?.focus?.({preventScroll:true});
}
