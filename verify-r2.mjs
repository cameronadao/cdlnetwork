import {createSignedDownloads,getDeliveryAssets} from './netlify/functions/_shared/commerce.mjs';
try {
  const ids = Object.keys(await getDeliveryAssets());
  if (!ids.length) throw Error();
  let n = 0;
  for (let i=0; i<ids.length; i+=4) {
    const groups = await Promise.all(ids.slice(i,i+4).map(createSignedDownloads));
    for (const links of groups) {
      for (const link of links) {
        const url = new URL(link.url);
        if (!url.pathname.startsWith('/cdb-digital-products/') || !url.searchParams.has('X-Amz-Signature')) throw Error();
        n++;
      }
    }
  }
  for (const id of ['the-bible-explained-a-complete-guide-to-the-66-books','petit-utile-fini']) {
    const [link] = await createSignedDownloads(id);
    const res = await fetch(link.url, {headers:{Range:'bytes=0-7'},redirect:'error',signal:AbortSignal.timeout(10000)});
    if (res.status!==206 || (await res.arrayBuffer()).byteLength!==8) throw Error();
    const publicResponse=await fetch(link.url.split('?')[0],{method:'HEAD',redirect:'error'});
    if (![400,401,403,404].includes(publicResponse.status)) throw Error();
  }
  console.log('Private R2 verified',ids.length,n);
} catch {
  console.error('R2 verification failed. Check EU bucket, credentials and manifest.');
  process.exitCode=1;
}
