import React, { useCallback, useEffect, useState } from 'react'
import { useTranslate, useNotify, usePermissions } from 'react-admin'
import { Title } from '../common'
import { adminFetch } from './api'
import './admin.css'

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${val.toFixed(val >= 10 ? 1 : 2)} ${units[idx]}`
}

const formatDuration = (seconds) => {
  const s = Math.max(0, seconds || 0)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

const formatTime = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString()
}

const AdminPage = () => {
  const translate = useTranslate()
  const notify = useNotify()
  const { permissions } = usePermissions()
  const [tab, setTab] = useState('overview')
  const [overview, setOverview] = useState(null)
  const [settings, setSettings] = useState(null)
  const [sessions, setSessions] = useState([])
  const [audit, setAudit] = useState({ items: [], total: 0 })
  const [actionFilter, setActionFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const loadTab = useCallback(
    async (target) => {
      try {
        if (target === 'overview') {
          setOverview(await adminFetch('/api/admin/overview'))
        } else if (target === 'access') {
          setSettings(await adminFetch('/api/admin/auth-settings'))
        } else if (target === 'sessions') {
          const data = await adminFetch('/api/admin/sessions')
          setSessions(Array.isArray(data) ? data : [])
        } else if (target === 'audit') {
          const q = actionFilter
            ? `?limit=100&action=${encodeURIComponent(actionFilter.trim())}`
            : '?limit=100'
          setAudit(await adminFetch(`/api/admin/audit${q}`))
        }
        setError('')
      } catch (err) {
        setError(err.status ? err.message : 'ocarine.security.requestFailed')
      }
    },
    [actionFilter],
  )

  useEffect(() => {
    if (permissions === 'admin') {
      loadTab(tab)
    }
  }, [permissions, tab, loadTab])

  if (permissions !== 'admin') {
    return (
      <main className="oc-admin-page">
        <div className="oc-admin-banner oc-admin-banner-error" role="alert">
          {translate('ocarine.admin.denied')}
        </div>
      </main>
    )
  }

  const saveSettings = async (event) => {
    event.preventDefault()
    if (!settings) return
    setBusy(true)
    try {
      const updated = await adminFetch('/api/admin/auth-settings', {
        method: 'PUT',
        body: JSON.stringify({
          registrationPaused: settings.registrationPaused,
          emailRegistrationEnabled: settings.emailRegistrationEnabled,
          googleEnabled: settings.googleEnabled,
          appleEnabled: settings.appleEnabled,
          maxSessionsPerUser: Number(settings.maxSessionsPerUser),
          botProtectionEnabled: settings.botProtectionEnabled,
        }),
      })
      setSettings(updated)
      notify('ocarine.admin.settingsSaved', 'info')
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const revokeSession = async (id) => {
    setBusy(true)
    try {
      await adminFetch(`/api/admin/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      notify('ocarine.security.sessionRevoked', 'info')
      await loadTab('sessions')
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const statusBadge = (status) => {
    if (status === 'ok') return 'oc-admin-badge oc-admin-badge-ok'
    if (status === 'empty_suspected_unmount')
      return 'oc-admin-badge oc-admin-badge-warn'
    return 'oc-admin-badge oc-admin-badge-err'
  }

  return (
    <main className="oc-admin-page">
      <Title subTitle={translate('ocarine.admin.title')} />
      <header className="oc-admin-header">
        <h1>{translate('ocarine.admin.title')}</h1>
        <button
          type="button"
          className="oc-admin-btn"
          onClick={() => loadTab(tab)}
        >
          {translate('ra.action.refresh')}
        </button>
      </header>

      <div className="oc-admin-tabs" role="tablist">
        {['overview', 'access', 'sessions', 'audit'].map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className="oc-admin-tab"
            onClick={() => setTab(key)}
          >
            {translate(`ocarine.admin.tabs.${key}`)}
          </button>
        ))}
      </div>

      {error && (
        <div className="oc-admin-banner oc-admin-banner-error" role="alert">
          {translate(error)}
        </div>
      )}

      {tab === 'overview' && overview && (
        <>
          <section className="oc-admin-grid">
            <div className="oc-admin-card">
              <div className="oc-admin-label">
                {translate('ocarine.admin.users')}
              </div>
              <div className="oc-admin-metric">{overview.totalUsers}</div>
              <div className="oc-admin-muted">
                {translate('ocarine.admin.privileged2fa', {
                  done: overview.privilegedWith2FA,
                  total: overview.privilegedUsers,
                })}
              </div>
            </div>
            <div className="oc-admin-card">
              <div className="oc-admin-label">
                {translate('ocarine.admin.catalog')}
              </div>
              <div className="oc-admin-metric">{overview.songs}</div>
              <div className="oc-admin-muted">
                {translate('ocarine.admin.catalogDetails', {
                  albums: overview.albums,
                  artists: overview.artists,
                  missing: overview.missingSongs,
                })}
              </div>
            </div>
            <div className="oc-admin-card">
              <div className="oc-admin-label">
                {translate('ocarine.admin.activeSessions')}
              </div>
              <div className="oc-admin-metric">{overview.activeSessions}</div>
              <div className="oc-admin-muted">
                {translate('ocarine.admin.auditCount', {
                  count: overview.auditEvents,
                })}
              </div>
            </div>
            <div className="oc-admin-card">
              <div className="oc-admin-label">
                {translate('ocarine.admin.runtime')}
              </div>
              <div className="oc-admin-metric">
                {formatDuration(overview.uptimeSeconds)}
              </div>
              <div className="oc-admin-muted">
                {overview.goVersion} · {formatBytes(overview.memoryAllocBytes)}{' '}
                / {formatBytes(overview.memorySysBytes)}
              </div>
            </div>
          </section>

          <section className="oc-admin-card">
            <h2>{translate('ocarine.admin.rolesBreakdown')}</h2>
            <div className="oc-admin-actions">
              {Object.entries(overview.usersByRole || {}).map(
                ([role, count]) => (
                  <span key={role} className="oc-admin-badge">
                    {translate(`ocarine.roles.${role}`)}: {count}
                  </span>
                ),
              )}
            </div>
          </section>

          <section className="oc-admin-card">
            <h2>{translate('ocarine.admin.storageHealth')}</h2>
            {(overview.libraries || []).map((lib) => (
              <div key={lib.id} className="oc-admin-row">
                <div>
                  <strong>{lib.name}</strong>
                  <div className="oc-admin-muted">{lib.path}</div>
                  {lib.error && (
                    <div className="oc-admin-muted">{lib.error}</div>
                  )}
                </div>
                <span className={statusBadge(lib.status)}>
                  {translate(`ocarine.admin.mountStatus.${lib.status}`)}
                </span>
              </div>
            ))}
            {overview.diskData && (
              <div className="oc-admin-row">
                <div>
                  <strong>{translate('ocarine.admin.dataDisk')}</strong>
                  <div className="oc-admin-muted">{overview.diskData.path}</div>
                </div>
                <span className="oc-admin-muted">
                  {formatBytes(overview.diskData.availableBytes)} /{' '}
                  {formatBytes(overview.diskData.totalBytes)}
                </span>
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'access' && settings && (
        <form className="oc-admin-card" onSubmit={saveSettings}>
          <h2>{translate('ocarine.admin.accessControls')}</h2>
          {[
            ['registrationPaused', null, 'ocarine.admin.pauseRegistration'],
            [
              'emailRegistrationEnabled',
              'emailRegistrationConfigured',
              'ocarine.admin.emailRegistration',
            ],
            [
              'googleEnabled',
              'googleConfigured',
              'ocarine.admin.googleLogin',
              'googleRegistrationConfigured',
            ],
            [
              'appleEnabled',
              'appleConfigured',
              'ocarine.admin.appleLogin',
              'appleRegistrationConfigured',
            ],
            ['requirePrivileged2FA', null, 'ocarine.admin.require2fa'],
            ['botProtectionEnabled', null, 'ocarine.admin.botProtection'],
          ].map(([key, cfgKey, label, registrationKey]) => (
            <div key={key} className="oc-admin-row">
              <label htmlFor={`oc-setting-${key}`}>
                {translate(label)}{' '}
                {cfgKey && settings[cfgKey] && (
                  <span className="oc-admin-badge">
                    {translate(
                      !settings.registrationPaused &&
                        settings[key] &&
                        (!registrationKey || settings[registrationKey])
                        ? 'ocarine.admin.signupOpen'
                        : 'ocarine.admin.signupClosed',
                    )}
                  </span>
                )}
                {cfgKey && !settings[cfgKey] && (
                  <span className="oc-admin-badge oc-admin-badge-warn">
                    {translate('ocarine.admin.notConfigured')}
                  </span>
                )}
              </label>
              <input
                id={`oc-setting-${key}`}
                type="checkbox"
                disabled={key === 'requirePrivileged2FA'}
                checked={Boolean(settings[key])}
                onChange={(e) =>
                  setSettings({ ...settings, [key]: e.target.checked })
                }
              />
            </div>
          ))}
          <div className="oc-admin-row">
            <label htmlFor="oc-setting-max-sessions">
              {translate('ocarine.admin.maxSessions')}
            </label>
            <input
              id="oc-setting-max-sessions"
              className="oc-admin-input"
              type="number"
              min={0}
              max={100}
              value={settings.maxSessionsPerUser}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  maxSessionsPerUser: e.target.value,
                })
              }
            />
          </div>
          <div className="oc-admin-actions" style={{ marginTop: 16 }}>
            <button
              type="submit"
              className="oc-admin-btn oc-admin-btn-primary"
              disabled={busy}
            >
              {translate('ra.action.save')}
            </button>
          </div>
        </form>
      )}

      {tab === 'sessions' && (
        <section className="oc-admin-card">
          <h2>{translate('ocarine.admin.activeSessions')}</h2>
          <div className="oc-admin-table-wrap">
            <table className="oc-admin-table">
              <thead>
                <tr>
                  <th>{translate('ocarine.admin.user')}</th>
                  <th>{translate('ocarine.security.device')}</th>
                  <th>{translate('ocarine.security.method')}</th>
                  <th>{translate('ocarine.security.ip')}</th>
                  <th>{translate('ocarine.security.lastSeen')}</th>
                  <th>{translate('ocarine.security.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>{s.userName || s.userId}</td>
                    <td>
                      {s.label || translate('ocarine.security.unknownDevice')}
                    </td>
                    <td>{s.authMethod}</td>
                    <td>{s.ip || '—'}</td>
                    <td>{formatTime(s.lastSeenAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="oc-admin-btn oc-admin-btn-danger"
                        disabled={busy}
                        onClick={() => revokeSession(s.id)}
                      >
                        {translate('ocarine.security.revoke')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'audit' && (
        <section className="oc-admin-card">
          <div className="oc-admin-row">
            <h2>
              {translate('ocarine.admin.auditLog')} ({audit.total})
            </h2>
            <div className="oc-admin-actions">
              <input
                className="oc-admin-input"
                placeholder={translate('ocarine.admin.filterAction')}
                aria-label={translate('ocarine.admin.filterAction')}
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              />
              <button
                type="button"
                className="oc-admin-btn"
                onClick={() => loadTab('audit')}
              >
                {translate('ra.action.search')}
              </button>
            </div>
          </div>
          <div className="oc-admin-table-wrap">
            <table className="oc-admin-table">
              <thead>
                <tr>
                  <th>{translate('ocarine.admin.time')}</th>
                  <th>{translate('ocarine.admin.actor')}</th>
                  <th>{translate('ocarine.admin.action')}</th>
                  <th>{translate('ocarine.admin.target')}</th>
                  <th>{translate('ocarine.security.ip')}</th>
                  <th>{translate('ocarine.admin.details')}</th>
                </tr>
              </thead>
              <tbody>
                {(audit.items || []).map((ev) => (
                  <tr key={ev.id}>
                    <td>{formatTime(ev.createdAt)}</td>
                    <td>{ev.actorUsername || ev.actorId || '—'}</td>
                    <td>
                      <code>{ev.action}</code>
                    </td>
                    <td>
                      {ev.targetType
                        ? `${ev.targetType}:${ev.targetId || ''}`
                        : ev.targetId || '—'}
                    </td>
                    <td>{ev.ip || '—'}</td>
                    <td>
                      <code>{ev.details}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  )
}

export default AdminPage
