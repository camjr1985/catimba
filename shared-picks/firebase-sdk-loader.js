import {FIREBASE_SDK_VERSION,createFirebaseSharedPicksProvider,createFirebaseGoogleSession} from './firebase-adapter.js?v=20261202-google-popup-1';

/** Explicit opt-in; merely importing this file makes no network request. */
export async function loadPinnedFirebaseSdk(){
  const base=`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const modules=await Promise.all([import(`${base}/firebase-app.js`),import(`${base}/firebase-auth.js`),import(`${base}/firebase-firestore.js`)]);
  return Object.assign({},...modules);
}

/** Public Firebase WEB configuration only. No admin credential is accepted. */
export function initializeCatimbaFirebase({firebaseConfig,sdk,fixtureIds,timeoutMs=15_000}={}){
  const required=['apiKey','authDomain','projectId','appId'];
  if(!firebaseConfig||Object.keys(firebaseConfig).some(key=>!required.includes(key))
    ||required.some(key=>typeof firebaseConfig[key]!=='string'||!firebaseConfig[key].length)
    ||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(firebaseConfig.projectId)
    ||firebaseConfig.authDomain!==`${firebaseConfig.projectId}.firebaseapp.com`
    ||['initializeApp','getAuth','getFirestore'].some(name=>typeof sdk?.[name]!=='function'))throw TypeError('Invalid public Firebase Web configuration.');
  const app=sdk.initializeApp({...firebaseConfig},'catimba-shared-picks');
  const auth=sdk.getAuth(app),db=sdk.getFirestore(app);
  return {
    provider:createFirebaseSharedPicksProvider({sdk,auth,db,fixtureIds,timeoutMs}),
    session:createFirebaseGoogleSession({sdk,auth,db,timeoutMs})
  };
}
