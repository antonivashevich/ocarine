import React, { useCallback, useEffect, useState } from 'react'
import { useTranslate, useNotify, useLogout } from 'react-admin'
import { QRCodeSVG } from 'qrcode.react'
import { Title } from '../common'
import { adminFetch } from './api'
import './admin.css'

const formatTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

const SecurityPage = ({ enrollment = false, onContinue }) => {
  const translate = useTranslate()
  const notify = useNotify()
  const logout = useLogout()
  const [status, setStatus] = useState(null)
  const [sessions, setSessions] = useState([])
  const [setup, setSetup] = useState(null)
  const [recoveryCodes, setRecoveryCodes] = useState(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [twoFactor, sessionList] = await Promise.all([
        adminFetch('/api/security/2fa'),
        adminFetch('/api/security/sessions'),
      ])
      setStatus(twoFactor)
      setSessions(Array.isArray(sessionList) ? sessionList : [])
      if (twoFactor && !enrollment) {
        localStorage.setItem(
          'twoFactorSetupRequired',
          twoFactor.setupRequired ? 'true' : 'false',
        )
      }
      setError('')
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    }
  }, [enrollment])

  useEffect(() => {
    load()
  }, [load])

  const startSetup = async () => {
    setBusy(true)
    setError('')
    try {
      const data = await adminFetch('/api/security/2fa/setup', {
        method: 'POST',
      })
      setSetup(data)
      setCode('')
      setRecoveryCodes(null)
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const enable2FA = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const session = localStorage.getItem('sessionId')
      const data = await adminFetch('/api/security/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code }),
      })
      if (session !== localStorage.getItem('sessionId')) return
      if (data.subsonicToken && data.subsonicSalt) {
        localStorage.setItem('subsonic-token', data.subsonicToken)
        localStorage.setItem('subsonic-salt', data.subsonicSalt)
        localStorage.setItem('twoFactorSetupRequired', 'false')
      }
      setSetup(null)
      setCode('')
      setRecoveryCodes(data.recoveryCodes || [])
      notify('ocarine.security.twoFactorEnabled', 'info')
      await load()
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const disable2FA = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await adminFetch('/api/security/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ code }),
      })
      setCode('')
      setRecoveryCodes(null)
      notify('ocarine.security.twoFactorDisabled', 'info')
      await load()
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const regenerateCodes = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await adminFetch('/api/security/2fa/recovery-codes', {
        method: 'POST',
        body: JSON.stringify({ code }),
      })
      setCode('')
      setRecoveryCodes(data.recoveryCodes || [])
      notify('ocarine.security.recoveryCodesUpdated', 'info')
      await load()
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const revokeSession = async (id, isCurrent) => {
    setBusy(true)
    try {
      await adminFetch(`/api/security/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      notify('ocarine.security.sessionRevoked', 'info')
      if (isCurrent) {
        logout()
        return
      }
      await load()
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  const revokeAll = async (keepCurrent) => {
    setBusy(true)
    try {
      await adminFetch('/api/security/sessions/revoke-all', {
        method: 'POST',
        body: JSON.stringify({ keepCurrent }),
      })
      notify('ocarine.security.allSessionsRevoked', 'info')
      if (!keepCurrent) {
        logout()
        return
      }
      await load()
    } catch (err) {
      setError(err.status ? err.message : 'ocarine.security.requestFailed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role={enrollment ? 'main' : undefined}
      className="oc-admin-page"
      data-enrollment={enrollment}
    >
      {!enrollment && <Title subTitle="ocarine.security.title" />}
      <header className="oc-admin-header">
        <h1>{translate('ocarine.security.title')}</h1>
        {enrollment && (
          <button
            type="button"
            className="oc-admin-btn"
            onClick={() => logout()}
          >
            {translate('ra.auth.logout')}
          </button>
        )}
      </header>

      {error && (
        <div className="oc-admin-banner oc-admin-banner-error" role="alert">
          {translate(error)}
        </div>
      )}

      {status?.setupRequired && (
        <div className="oc-admin-banner" role="alert">
          {translate('ocarine.security.privilegedBanner')}
        </div>
      )}

      <section className="oc-admin-card" aria-labelledby="oc-2fa-heading">
        <div className="oc-admin-row">
          <h2 id="oc-2fa-heading">{translate('ocarine.security.twoFactor')}</h2>
          <span
            className={`oc-admin-badge ${status?.enabled ? 'oc-admin-badge-ok' : status?.required ? 'oc-admin-badge-warn' : ''}`}
          >
            {status?.enabled
              ? translate('ocarine.security.enabled')
              : translate('ocarine.security.disabled')}
          </span>
        </div>

        {!status?.enabled && !setup && (
          <div className="oc-admin-actions">
            <p className="oc-admin-muted">
              {translate('ocarine.security.twoFactorDescription')}
            </p>
            <button
              type="button"
              className="oc-admin-btn oc-admin-btn-primary"
              disabled={busy}
              onClick={startSetup}
            >
              {translate('ocarine.security.startSetup')}
            </button>
          </div>
        )}

        {setup && (
          <form onSubmit={enable2FA}>
            <p className="oc-admin-muted">
              {translate('ocarine.security.setupInstructions')}
            </p>
            <QRCodeSVG
              className="oc-setup-qr"
              value={setup.uri}
              size={244}
              level="M"
              marginSize={4}
              role="img"
              aria-label={translate('ocarine.security.qrLabel')}
            />
            <details className="oc-setup-manual">
              <summary>{translate('ocarine.security.manualSetup')}</summary>
              <div className="oc-admin-label">
                {translate('ocarine.security.secretKey')}
              </div>
              <div className="oc-admin-code-box">{setup.secret}</div>
              <div className="oc-admin-label">
                {translate('ocarine.security.otpauthUri')}
              </div>
              <div className="oc-admin-code-box">{setup.uri}</div>
            </details>
            <div className="oc-admin-actions">
              <label htmlFor="oc-2fa-enable-code" className="oc-admin-label">
                {translate('ocarine.security.verificationCode')}
              </label>
              <input
                id="oc-2fa-enable-code"
                className="oc-admin-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button
                type="submit"
                className="oc-admin-btn oc-admin-btn-primary"
                disabled={busy}
              >
                {translate('ocarine.security.confirmEnable')}
              </button>
              <button
                type="button"
                className="oc-admin-btn"
                disabled={busy}
                onClick={() => {
                  setSetup(null)
                  setCode('')
                }}
              >
                {translate('ra.action.cancel')}
              </button>
            </div>
          </form>
        )}

        {recoveryCodes && recoveryCodes.length > 0 && (
          <div>
            <div className="oc-admin-banner" role="status">
              {translate('ocarine.security.saveRecoveryCodes')}
            </div>
            <div className="oc-recovery-grid">
              {recoveryCodes.map((rc) => (
                <div key={rc} className="oc-admin-code-box">
                  {rc}
                </div>
              ))}
            </div>
          </div>
        )}

        {enrollment && recoveryCodes?.length > 0 && (
          <button
            type="button"
            className="oc-admin-btn oc-admin-btn-primary"
            onClick={onContinue}
          >
            {translate('ocarine.security.continue')}
          </button>
        )}

        {!enrollment && status?.enabled && (
          <div>
            <p className="oc-admin-muted">
              {translate('ocarine.security.recoveryRemaining', {
                count: status.recoveryCodesRemaining ?? 0,
              })}
            </p>
            <form className="oc-admin-actions" onSubmit={regenerateCodes}>
              <input
                className="oc-admin-input"
                placeholder={translate('ocarine.security.verificationCode')}
                aria-label={translate('ocarine.security.verificationCode')}
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
              <button type="submit" className="oc-admin-btn" disabled={busy}>
                {translate('ocarine.security.regenerateCodes')}
              </button>
              <button
                type="button"
                className="oc-admin-btn oc-admin-btn-danger"
                disabled={busy || status.required}
                onClick={disable2FA}
              >
                {translate('ocarine.security.disableTwoFactor')}
              </button>
            </form>
            {status.required && (
              <p className="oc-admin-muted">
                {translate('ocarine.security.cannotDisablePrivileged')}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="oc-admin-card" aria-labelledby="oc-sessions-heading">
        <div className="oc-admin-row">
          <h2 id="oc-sessions-heading">
            {translate('ocarine.security.sessions')}
          </h2>
          <div className="oc-admin-actions">
            <button
              type="button"
              className="oc-admin-btn"
              disabled={busy}
              onClick={() => revokeAll(true)}
            >
              {translate('ocarine.security.signOutOthers')}
            </button>
            <button
              type="button"
              className="oc-admin-btn oc-admin-btn-danger"
              disabled={busy}
              onClick={() => revokeAll(false)}
            >
              {translate('ocarine.security.signOutEverywhere')}
            </button>
          </div>
        </div>
        {sessions.length === 0 ? (
          <p className="oc-admin-muted">
            {translate('ocarine.security.noSessions')}
          </p>
        ) : (
          <div className="oc-admin-table-wrap">
            <table className="oc-admin-table">
              <thead>
                <tr>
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
                    <td>
                      {s.label || translate('ocarine.security.unknownDevice')}{' '}
                      {s.current && (
                        <span className="oc-admin-badge oc-admin-badge-ok">
                          {translate('ocarine.security.current')}
                        </span>
                      )}
                    </td>
                    <td>{s.authMethod}</td>
                    <td>{s.ip || '—'}</td>
                    <td>{formatTime(s.lastSeenAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="oc-admin-btn oc-admin-btn-danger"
                        disabled={busy}
                        onClick={() => revokeSession(s.id, s.current)}
                      >
                        {translate('ocarine.security.revoke')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default SecurityPage
