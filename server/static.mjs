import path from 'node:path';
import {stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {ROOT} from './env.mjs';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.glb':'model/gltf-binary','.mp4':'video/mp4'};
export function distPath(raw,root=path.join(ROOT,'dist')){
 let url;try{url=decodeURIComponent(String(raw||'/').split('?')[0])}catch{return null}
 if(!url.startsWith('/')||url.includes('\\')||url.includes('\0')||url.split('/').some(s=>s.startsWith('.')))return null;
 const target=path.resolve(root,'.'+(url==='/'?'/index.html':url));
 return target.startsWith(path.resolve(root)+path.sep)?target:null;
}
export async function serveDist(req,res){
 if(process.env.NODE_ENV!=='production'||!['GET','HEAD'].includes(req.method)||String(req.url||'').startsWith('/api/'))return false;
 const file=distPath(req.url);if(!file)return false;
 const type=types[path.extname(file).toLowerCase()];if(!type)return false;
 let info;try{info=await stat(file)}catch{return false}
 if(!info.isFile())return false;
 res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Cache-Control':file.endsWith('index.html')?'no-cache':'public, max-age=3600'});
 if(req.method==='HEAD'){res.end();return true}
 const stream=createReadStream(file);res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);return true;
}
