/* Keyboard continuity uses the actual gallery and a DOM model, never a browser. */
const assert=require('node:assert/strict');
const {fixture,walk}=require('./club-selection-qa.cjs');
const posts=[1,2,3,4,5].map(id=>({id:String(id),author:'Catimba',postUrl:`https://x.com/Catimba/status/${id}`,imageUrl:`https://pbs.twimg.com/media/QATEST${id}.jpg`,title:`Fixture ${id}`}));
const byText=(root,text)=>walk(root).find(node=>node.tagName==='BUTTON'&&node.textContent===text);
const picture=(root,id)=>walk(root).find(node=>node.getAttribute('aria-label')===`Mostrar pôster: Fixture ${id}`);
(async()=>{
 const {mountXGallery}=await import('./x-gallery.js');const env=fixture(),gallery=mountXGallery(env.container,{posts});
 const first=picture(env.container,1);first.focus();first.trigger('click');
 const poster=byText(env.container,'Pôster');assert.equal(gallery.mode,'poster');assert.equal(first.isConnected,false);assert.equal(env.doc.activeElement,poster);assert.deepEqual(poster.focusOptions,{preventScroll:true});
 const next=byText(env.container,'Próxima');next.focus();next.trigger('click');assert.equal(gallery.currentId,'2');assert.equal(env.doc.activeElement,next,'Stable navigation retains focus');
 gallery.showGrid();const second=picture(env.container,2);second.focus();gallery.setPosts(posts);
 const replacement=picture(env.container,2);assert.notEqual(replacement,second);assert.equal(env.doc.activeElement,replacement,'A focused image is restored by identity after refresh');assert.deepEqual(replacement.focusOptions,{preventScroll:true});
 const search=env.doc.createElement('input');env.doc.body.append(search);search.focus();gallery.setPosts(posts.slice(1));assert.equal(env.doc.activeElement,search,'An automatic refresh never steals external focus');
 gallery.showPoster('3');assert.equal(env.doc.activeElement,search,'Programmatic mode changes never steal external focus');
 gallery.showGrid();const focused=picture(env.container,3);focused.focus();gallery.setPosts(posts.filter(post=>post.id!=='3'));assert.equal(env.doc.activeElement,byText(env.container,'Mosaico'),'Removed selection returns to a connected mode control');
 const remaining=picture(env.container,1);remaining.focus();gallery.setPosts([]);const heading=walk(env.container).find(node=>node.className==='x-gallery__heading');assert.equal(env.doc.activeElement,heading,'An empty gallery retains a connected reading destination');assert.deepEqual(heading.focusOptions,{preventScroll:true});
 console.log('PASS gallery selection/refresh keeps connected keyboard focus, preserves external editing and retains mode/navigation. DOM model only.');
})().catch(error=>{console.error(error);process.exitCode=1;});
