/** View-only: receives already validated ESPN events; no requests or private state. */
export function createMatchEventList(document,data={}){
 const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const section=make('section');section.className='match-event-list';section.setAttribute('aria-label','Gols, cartões e substituições da partida');section.append(make('h4','Gols, cartões e substituições'));
 const events=Array.isArray(data.matchEvents)?data.matchEvents.slice(-300).filter(event=>event.scoring===true||['yellow-card','red-card','yellow-red-card','substitution'].includes(event.type)):[];
 if(!events.length){section.append(make('p',data.state==='pre'?'O jogo ainda não começou.':data.eventsComplete?'A fonte ainda não registrou gols, cartões ou substituições nesta partida.':'Lances ainda não informados nesta consulta.'));return section;}
 const list=make('ol');list.className='match-event-list__items';
 const item=event=>{const row=make('li'),minute=make('strong',event.minute||'—'),description=make('span');row.className='match-event-list__item';
  const icon=make('span',event.scoring?'⚽':event.type==='yellow-card'?'🟨':event.type==='substitution'?'↔':'🟥');icon.setAttribute('aria-hidden','true');description.append(icon,document.createTextNode(' '+(event.team?event.team+' · ':'')+event.text));row.append(minute,description);return row;};
 for(const event of events.slice(-8).reverse())list.append(item(event));section.append(list);
 if(events.length>8){const older=make('details'),summary=make('summary',`Ver os ${events.length-8} lances anteriores`),history=make('ol');history.className='match-event-list__items';for(const event of events.slice(0,-8).reverse())history.append(item(event));older.append(summary,history);section.append(older);}
 if(data.eventsComplete!==true)section.append(make('p','Exibindo os lances disponíveis nesta consulta; o histórico pode estar incompleto.'));return section;
}
