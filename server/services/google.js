import { createRemoteJWKSet, jwtVerify } from 'jose'
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
  timeoutDuration: 5000,
})
// Only display Google-hosted images supplied by a verified identity token.
function profilePicture(value) {
  if (typeof value !== 'string' || value.length > 2048) return
  try {
    const url = new URL(value)
    if (
      /^https:\/\/lh[0-9]+\.googleusercontent\.com$/.test(url.origin) &&
      !url.username &&
      !url.password &&
      url.pathname.length > 1 &&
      url.href.length <= 2048
    )
      return url.href
  } catch {
    // A missing or invalid optional picture must not prevent sign-in.
  }
}
export async function verifyGoogle(token, clientId, nonce, keySet = keys) {
  if (!clientId || !nonce) throw Error('Google account unavailable')
  const { payload } = await jwtVerify(token, keySet, {
    algorithms: ['RS256'],
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
    requiredClaims: ['exp', 'iat', 'email', 'sub', 'nonce'],
    maxTokenAge: '5m',
  })
  if (
    payload.nonce !== nonce ||
    payload.email_verified !== true ||
    typeof payload.email !== 'string' ||
    payload.email.length > 254 ||
    !payload.sub ||
    payload.sub.length > 255 ||
    (payload.azp && payload.azp !== clientId)
  )
    throw Error('Invalid Google identity')
  return {
    email: payload.email.trim().toLowerCase(),
    sub: payload.sub,
    picture: profilePicture(payload.picture),
    name: (
      (typeof payload.name === 'string' && payload.name.trim()) ||
      payload.email.split('@')[0]
    ).slice(0, 90),
  }
}
