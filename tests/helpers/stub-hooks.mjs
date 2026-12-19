// Redirige @netlify/blobs et web-push vers des doublures locales (tests uniquement, aucune dépendance installée).
const stubs={'@netlify/blobs':new URL('./fake-blobs.mjs',import.meta.url).href,'web-push':new URL('./web-push-stub.mjs',import.meta.url).href}
export async function resolve(specifier,context,next){return stubs[specifier]?{url:stubs[specifier],shortCircuit:true}:next(specifier,context)}
