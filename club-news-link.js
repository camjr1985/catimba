import {findNewsClub} from './news-clubs.js?v=20261201-precisao-1';
import {createClubLogo} from './club-logos.js?v=20261201-tabelas-1';

/** Reuses the club picker from a table without changing competition or saved scores. */
export function createClubNewsButton(document,teamName,identity={}){
  const club=findNewsClub(teamName,identity);if(!club)return null;
  const button=document.createElement('button');button.type='button';button.className='team-news-link';
  button.dataset.clubNews=club.id;button.setAttribute('aria-label',`Ver notícias do ${club.name}`);
  const image=createClubLogo(document,club,{size:24});
  const label=document.createElement('span');label.textContent=teamName;
  const hint=document.createElement('small');hint.textContent='Notícias';
  button.append(image,label,hint);
  button.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('catimba:club-news',{detail:{clubId:club.id}})));
  return button;
}
