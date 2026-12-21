let signedInAccount,
  sessionVersion = 0
export function setAccount(key) {
  sessionVersion++
  signedInAccount = key
}
export function api(path, method = 'GET', data, onProgress) {
  return new Promise((resolve, reject) => {
    const version = sessionVersion
    const account = signedInAccount
    const xhr = new XMLHttpRequest()
    xhr.open(method, '/api' + path)
    xhr.withCredentials = true
    xhr.timeout = data instanceof FormData ? 120000 : 30000
    xhr.ontimeout = () => reject(Error('Request timed out. Refresh before retrying.'))
    xhr.responseType = 'json'
    xhr.setRequestHeader('X-ProjectDesk', '1')
    if (account) xhr.setRequestHeader('X-Account', account)
    if (onProgress)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((100 * e.loaded) / e.total))
      }
    xhr.onload = () => {
      if (
        xhr.status === 401 &&
        // A response from an older session must not log out a new account.
        version === sessionVersion &&
        account &&
        !path.startsWith('/auth/google') &&
        !path.includes('/login')
      )
        window.dispatchEvent(new Event('expired'))
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response) resolve(xhr.response.data)
      else
        reject(
          Object.assign(
            Error(
              xhr.response?.error?.message ||
                (xhr.status === 404 && !xhr.response
                  ? 'The ProjectDesk API route is missing. Check the deployment settings.'
                  : '') ||
                (xhr.status >= 500
                  ? 'Server unavailable. Contact your college administrator.'
                  : 'Request failed. Please try again.')
            ),
            {
              status: xhr.status,
            }
          )
        )
    }
    xhr.onerror = () => reject(Error('Could not reach ProjectDesk. Check your connection.'))
    if (data instanceof FormData) xhr.send(data)
    else {
      if (data) xhr.setRequestHeader('Content-Type', 'application/json')
      xhr.send(data ? JSON.stringify(data) : null)
    }
  })
}

// The login response alone cannot show whether the browser accepted the HttpOnly cookie.
export async function confirmLogin(result) {
  let restored
  try {
    restored = await api('/auth/me')
  } catch (error) {
    if (error.status === 401)
      throw Error('Your browser did not save the session. Allow cookies for this site and log in again.')
    throw error
  }
  if (!restored?.user?._id || restored.user._id !== result?.user?._id)
    throw Error('The account changed in another tab. Reload before signing in.')
  return restored
}
