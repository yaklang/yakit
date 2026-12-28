const https = require('node:https')
const tls = require('node:tls')
const { readFileSync } = require('node:fs')
const { X509Certificate } = require('node:crypto')
const { HttpsProxyAgent } = require('hpagent')

// Explicitly trust additional enterprise CAs without replacing the default trust store.
// Unlike NODE_EXTRA_CA_CERTS, this also works with Legacy Electron's older Node runtime.
function getExtraCa(env) {
  const path = String(env.YAKIT_TLS_CA_FILE || '').trim()
  if (!path) return undefined
  try {
    const pem = readFileSync(path, 'utf8')
    const certs = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)
    if (!certs?.length) throw new Error('No PEM certificates found')
    for (const cert of certs) new X509Certificate(cert)
    const roots = typeof tls.getCACertificates === 'function' ? tls.getCACertificates('default') : tls.rootCertificates
    return [...roots, ...certs]
  } catch {
    // Fail closed: an unreadable or invalid file never disables certificate verification.
    process.emitWarning('Invalid YAKIT_TLS_CA_FILE; using the default TLS trust store.', {
      code: 'YAKIT_TLS_CA_FILE_INVALID',
    })
    return undefined
  }
}

function createHttpsAgent(env = process.env) {
  const proxy = env.https_proxy || env.HTTPS_PROXY
  const allowInsecureTls = ['1', 'true'].includes(
    String(env.YAKIT_INSECURE_TLS || '')
      .trim()
      .toLowerCase(),
  )
  const ca = getExtraCa(env)
  const tlsOptions = { rejectUnauthorized: !allowInsecureTls, ...(ca ? { ca } : {}) }
  if (!proxy) return new https.Agent(tlsOptions)

  // hpagent 1.2.0 handles the TLS connection to an HTTPS proxy separately from the target.
  // The legacy opt-out applies only to the target; the proxy certificate must still be verified.
  return new HttpsProxyAgent({
    proxy,
    ...tlsOptions,
    proxyRequestOptions: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
  })
}

module.exports = { createHttpsAgent }
