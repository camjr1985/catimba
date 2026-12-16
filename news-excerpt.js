// Complete attributed phrases only; no generated facts or host opinion.
const trailing=/\b(?:a|o|os|as|de|da|do|das|dos|e|em|com|por|para|que|um|uma|pelo|pela|ao|aos|se|no|na)\s*$/i;
const video=/melhores momentos|\baos \d+ min\b|\bgol de dentro\b|initial plugin text|^\s*\+/i;
export function completeNewsExcerpt(value,maxWords=25){
 if(typeof value!=='string'||!Number.isInteger(maxWords)||maxWords<1||maxWords>200)return '';
 const lines=value.trim().split(/\n+/).map(s=>s.trim().replace(/\s+/g,' ')).filter(s=>s&&!video.test(s));
 for(const line of lines){
  const sentences=line.split(/(?<=[.!?])\s+/u),selected=[];let count=0;
  for(const sentence of sentences){const words=sentence.trim().split(/\s+/u).filter(Boolean);if(words.length<3||trailing.test(sentence)||sentence.endsWith('…')||sentence.endsWith('...')||maxWords===25&&!/[.!?]["”']?$/.test(sentence)&&words.length>20)continue;if(count+words.length>maxWords||maxWords===25&&[...selected,sentence].join(' ').length>500){if(selected.length)break;continue;}selected.push(sentence);count+=words.length;}
  if(selected.length)return selected.join(' ');
 }
 return '';
}
