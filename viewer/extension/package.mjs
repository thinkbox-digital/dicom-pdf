import * as esbuild from 'esbuild';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {buildPdfWorker} from '../build-pdf-worker.mjs';
import {viewerTrustRoots} from '../build-trust-policy.mjs';
import {certificateNetwork,digicertTimestampFallback} from '../build-certificate-network.mjs';

export async function buildExtension({manifest,notices,installation,output,archive}) {
  const trustRoots=viewerTrustRoots();
  const network=certificateNetwork();
  const here = path.dirname(fileURLToPath(import.meta.url));
  const viewer = path.dirname(here);
  const root = path.dirname(viewer);
  const version=manifest.version;
  const metafiles=[];
  async function bundle(options){
    const result=await esbuild.build({...options,metafile:true});
    metafiles.push(result.metafile);
  }
  const fontDirectory=path.join(viewer,'node_modules/pdfjs-dist/standard_fonts');
  const fontData=Object.fromEntries(fs.readdirSync(fontDirectory).filter(name=>/\.(pfb|ttf)$/.test(name)).map(name=>[name,fs.readFileSync(path.join(fontDirectory,name)).toString('base64')]));
  fs.mkdirSync(output);
  const escape = value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  for (const name of ['viewer.html','viewer.css']) {
    let value = fs.readFileSync(path.join(here,name),'utf8');
    if (name.endsWith('.html')) value = value.replaceAll('__NOTICES__',escape(notices)).replaceAll('__VIEWER_VERSION__',version);
    fs.writeFileSync(path.join(output,name),value);
  }
  manifest.optional_host_permissions.push(...network.optionalHosts);
  manifest.content_security_policy.extension_pages=manifest.content_security_policy.extension_pages
    .replace(/connect-src ([^;]+);/,`connect-src $1 ${network.connectOrigins};`);
  fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  fs.cpSync(path.join(here,'icons'),path.join(output,'icons'),{recursive:true});
  fs.copyFileSync(path.join(viewer,'dicom-dictionary.json'),path.join(output,'dicom-dictionary.json'));
  fs.copyFileSync(path.join(viewer,'dicom-profile.mjs'),path.join(output,'dicom-profile.mjs'));
  await bundle({
    absWorkingDir:viewer,entryPoints:['extension/entry.js'],outfile:path.join(output,'viewer.js'),
    bundle:true,minify:true,format:'esm',target:['chrome120'],legalComments:'inline',external:['fs','path'],
    define:{PDF_WORKER_URL:JSON.stringify('pdf.worker.mjs'),DICOM_WORKER_URL:JSON.stringify('dicom.worker.mjs'),ARCHIVE_CHECK_WORKER_URL:JSON.stringify('archive-check.worker.mjs'),PDF_STANDARD_FONTS:JSON.stringify(fontData),DICOM_SIGNING_CA_ORIGINS:JSON.stringify(network.signingCaOrigins),DICOM_DIGICERT_TIMESTAMP_FALLBACK:JSON.stringify(digicertTimestampFallback())},loader:{'.wasm':'binary'}
  });
  await bundle({absWorkingDir:viewer,entryPoints:['archive-verification-worker.mjs'],outfile:path.join(output,'archive-check.worker.mjs'),bundle:true,minify:true,format:'esm',target:['chrome120'],legalComments:'inline',define:{DICOM_TRUST_ROOTS:trustRoots}});
  await bundle({
    absWorkingDir:viewer,entryPoints:['dicom-worker.mjs'],outfile:path.join(output,'dicom.worker.mjs'),
    bundle:true,minify:true,format:'esm',target:['chrome120'],legalComments:'inline',external:['fs','path'],loader:{'.wasm':'binary'}
  });
  await bundle({
    absWorkingDir:viewer,entryPoints:['extension/background.js'],outfile:path.join(output,'background.js'),
    bundle:true,minify:true,format:'esm',target:['chrome120'],legalComments:'inline'
  });
  metafiles.push(await buildPdfWorker(viewer,path.join(output,'pdf.worker.mjs')));
  writeInventory(viewer,output,manifest,metafiles);
  for (const name of ['LICENSE','NOTICE']) fs.copyFileSync(path.join(root,name),path.join(output,name));
  fs.writeFileSync(path.join(output,'THIRD_PARTY_NOTICES.txt'),notices);
  fs.writeFileSync(path.join(output,'INSTALL.md'),installation);
  const git = (...args)=>execFileSync('git',['-C',viewer,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  let source;
  try { source={revision:git('rev-parse','HEAD'),modified:Boolean(git('status','--porcelain','--','.'))}; }
  catch { source={revision:null,modified:null}; }
  const files = Object.fromEntries(fs.readdirSync(output,{recursive:true,withFileTypes:true})
    .filter(item=>item.isFile()).map(item=>{
      const file=path.join(item.parentPath,item.name);
      return [path.relative(output,file).split(path.sep).join('/'),createHash('sha256').update(fs.readFileSync(file)).digest('hex')];
    }).sort(([left],[right])=>left.localeCompare(right,'en')));
  fs.writeFileSync(path.join(output,'build-info.json'),JSON.stringify({
    project:version,readerHostVersion:1,
    source,files
  },null,2)+'\n');
  // Keep the distributable dependency-free and portable; Python is already used by verification tooling.
  execFileSync('python3',['-c',`import pathlib,zipfile,sys
source=pathlib.Path(sys.argv[1]); output=pathlib.Path(sys.argv[2])
with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
 for item in sorted(source.rglob('*')):
  if item.is_file():
   metadata=zipfile.ZipInfo(item.relative_to(source).as_posix(),(2026,11,14,0,0,0)); metadata.compress_type=zipfile.ZIP_DEFLATED; metadata.external_attr=0o644 << 16
   archive.writestr(metadata,item.read_bytes())
`,output,archive]);
}

function writeInventory(viewer,output,manifest,metafiles) {
  const lock=JSON.parse(fs.readFileSync(path.join(viewer,'package-lock.json'))).packages;
  const components=new Map();
  const bundles=[];
  for(const meta of metafiles) {
    for(const [file,record] of Object.entries(meta.outputs)) {
      const name=path.basename(file);
      const inputs=new Set();
      for(const [input,details] of Object.entries(record.inputs)) {
        if(!details.bytesInOutput||!input.startsWith('node_modules/'))continue;
        let directory=path.posix.dirname(input);
        while(directory!=='.'&&!Object.hasOwn(lock,directory))directory=path.posix.dirname(directory);
        if(directory==='.')throw new Error('Missing runtime dependency in lockfile: '+input);
        const pkg=JSON.parse(fs.readFileSync(path.join(viewer,directory,'package.json')));
        if(pkg.version!==lock[directory].version)throw new Error('Installed package differs from lock: '+directory);
        const ref='pkg:npm/'+pkg.name.replace('@','%40')+'@'+pkg.version;
        const component={type:'library','bom-ref':ref,purl:ref,name:pkg.name,version:pkg.version};
        if(typeof pkg.license==='string')component.licenses=[{license:{name:pkg.license}}];
        components.set(ref,component);
        inputs.add(ref);
      }
      const ref='bundle:'+name;
      const digest=createHash('sha256').update(fs.readFileSync(path.join(output,name))).digest('hex');
      components.set(ref,{type:'file',name,'bom-ref':ref,hashes:[{alg:'SHA-256',content:digest}]});
      bundles.push({ref,dependsOn:[...inputs].sort()});
    }
  }
  const bom={bomFormat:'CycloneDX',specVersion:'1.6',version:1,
    metadata:{component:{type:'application','bom-ref':'viewer',name:manifest.name,version:manifest.version}},
    components:[...components.values()].sort((a,b)=>a['bom-ref'].localeCompare(b['bom-ref'],'en')),
    dependencies:[{ref:'viewer',dependsOn:bundles.map(item=>item.ref).sort()},...bundles],
    properties:[{name:'scope',value:'JavaScript bundles and contributing npm packages. Codec implementation revisions, font and dictionary notices are in THIRD_PARTY_NOTICES.txt.'}]};
  fs.writeFileSync(path.join(output,'SBOM.cdx.json'),JSON.stringify(bom,null,2)+'\n');
}
