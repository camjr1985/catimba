import {findNewsClub} from './news-clubs.js?v=20261130-todas-series';

/** Reuses the club picker from a table without changing competition or saved scores. */
export function createClubNewsButton(document,teamName,identity={}){
  const club=findNewsClub(teamName,identity);if(!club)return null;
  const button=document.createElement('button');button.type='button';button.className='team-news-link';
  button.dataset.clubNews=club.id;button.setAttribute('aria-label',`Ver notícias do ${club.name}`);
  const image=document.createElement('img');image.src=club.logoUrl;image.alt='';image.width=28;image.height=28;image.loading='lazy';
  image.addEventListener('error',()=>{image.hidden=true;});
  const label=document.createElement('span');label.textContent=teamName;
  const hint=document.createElement('small');hint.textContent='Notícias';
  button.append(image,label,hint);
  button.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('catimba:club-news',{detail:{clubId:club.id}})));
  return button;
}
