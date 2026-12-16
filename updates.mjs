import {check,digest} from './engine.mjs'
import {checkUpdate,decodeBank,compare} from './bank.mjs'
// Deliberately transport-independent. Only a local fixture supplies bytes in 1.0.
export async function inspectManifest(manifest,readPackage,active,areas){
  check(Number.isSafeInteger(manifest.version)&&/^[a-f0-9]{64}$/.test(manifest.sha256))
  if(manifest.version<active.version)return null
  if(manifest.version===active.version){
    check(manifest.sha256===active.sha,'Conflicto de versión')
    return null
  }
  const file=await readPackage()
  check(await digest(await file.arrayBuffer())===manifest.sha256)
  const next=await decodeBank(file,areas)
  check(next.version===manifest.version&&checkUpdate(active,next))
  return {file,diff:compare(active,next)}
}
