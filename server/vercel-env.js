// This module must run before any application imports in the two Node entry points.
process.env.PROJECTDESK_VERCEL = '1'
if (process.env.VERCEL === '1' || process.env.NODE_ENV !== 'test') process.env.NODE_ENV = 'production'
