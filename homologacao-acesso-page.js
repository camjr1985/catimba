import {createAuthProbe} from './homologacao-acesso.js?v=20261201-acesso-1';

const controller=createAuthProbe();
const prepare=document.getElementById('prepare'),signin=document.getElementById('signin'),signout=document.getElementById('signout');
const status=document.getElementById('status'),account=document.getElementById('account');
controller.subscribe(view=>{
 status.textContent=view.message;
 account.hidden=!view.email;
 account.textContent=view.email?`Conta usada neste acesso: ${view.email}`:'';
 prepare.disabled=!view.canPrepare;signin.disabled=!view.canSignIn;signout.disabled=!view.canSignOut;
});
prepare.addEventListener('click',()=>{void controller.prepare();});
signin.addEventListener('click',()=>{void controller.signIn();});
signout.addEventListener('click',()=>{void controller.signOut();});
window.addEventListener('pagehide',()=>controller.destroy(),{once:true});
