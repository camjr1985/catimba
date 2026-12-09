/** View-only: receives already validated ESPN events; no requests or private state. */
export function createMatchEventList(document,data={}){
 const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const section=make('section');section.className='match-event-list';section.setAttribute('aria-label','Gols e cartões da partida');section.append(make('h4','Gols e cartões'));
 const events=Array.isArray(data.matchEvents)?data.matchEvents.slice(-300).filter(event=>event.scoring===true||['yellow-card','red-card','yellow-red-card'].includes(event.type)):[];
 if(!events.length){section.append(make('p',data.state==='pre'?'O jogo ainda não começou.':data.eventsComplete?'A fonte ainda não registrou gols ou cartões nesta partida.':'Gols e cartões ainda não informados nesta consulta.'));return section;}
 const list=make('ol');list.className='match-event-list__items';
 for(const event of events){const row=make('li'),minute=make('strong',event.minute||'—'),description=make('span');row.className='match-event-list__item';
  const icon=make('span',event.scoring?'⚽':event.type==='yellow-card'?'🟨':'🟥');icon.setAttribute('aria-hidden','true');description.append(icon,document.createTextNode(' '+(event.team?event.team+' · ':'')+event.text));row.append(minute,description);list.append(row);}
 section.append(list);if(data.eventsComplete!==true)section.append(make('p','Exibindo os lances disponíveis nesta consulta; o histórico pode estar incompleto.'));return section;
}
