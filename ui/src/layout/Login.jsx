import React, { useState, useCallback, useEffect } from 'react'
import { FaApple } from 'react-icons/fa'
import { FcGoogle } from 'react-icons/fc'
import { RiEyeLine, RiEyeOffLine } from 'react-icons/ri'
import './Login.css'
import PropTypes from 'prop-types'
import { Field, Form } from 'react-final-form'
import { useDispatch } from 'react-redux'
import { useHistory } from 'react-router-dom'
import { ThemeProvider } from '@material-ui/core/styles'
import {
  createMuiTheme,
  useCheckAuth,
  useLogin,
  useNotify,
  useTranslate,
  useVersion,
} from 'react-admin'
import OcarineMark from '../common/OcarineMark'

import Notification from './Notification'
import useCurrentTheme from '../themes/useCurrentTheme'
import config from '../config'
import { baseUrl } from '../utils/urls'
import { clearQueue } from '../actions'

const renderInput = ({
  meta: { touched, error } = {},
  input: { ...inputProps },
  label,
  type,
  autoComplete,
  disabled,
  autoFocus,
  spellCheck,
}) => {
  const visibleError = touched && error
  return (
    <label>
      {label}
      <input
        {...inputProps}
        type={type || inputProps.type || 'text'}
        autoComplete={autoComplete}
        disabled={disabled}
        autoFocus={autoFocus}
        spellCheck={spellCheck}
        autoCapitalize="none"
        autoCorrect="off"
        aria-invalid={visibleError ? 'true' : undefined}
      />
      {visibleError && <small role="alert">{visibleError}</small>}
    </label>
  )
}

const AuthPanel = ({ title, children }) => (
  <div className="oc-auth-panel">
    <div className="oc-brand-row">
      <OcarineMark className="oc-mark" size={32} />
      <span className="oc-brand-name">Ocarine</span>
    </div>
    <h1>{title}</h1>
    {children}
  </div>
)

const EmailRegistration = ({ onCancel, onLogin, loading }) => {
  const translate = useTranslate()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [remaining, setRemaining] = useState(0)
  const disabled = busy || loading

  useEffect(() => {
    if (!remaining) return
    const timer = setTimeout(() => setRemaining(remaining - 1), 1000)
    return () => clearTimeout(timer)
  }, [remaining])

  const submit = async (verify, fields) => {
    const address = email.trim().toLowerCase()
    const body = { email: address }
    const website = fields?.get('website')
    if (website) body.website = website
    if (verify) {
      body.code = fields.get('code')
      body.password = fields.get('password')
      if (body.password !== fields.get('confirmPassword')) {
        setError('ra.validation.passwordDoesNotMatch')
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(
        baseUrl('/auth/register/' + (verify ? 'verify' : 'code')),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      )
      if (!response.ok) {
        const messages = {
          400: verify ? 'registration_password' : 'registration_address',
          401: 'registration_invalid',
          409: 'registration_exists',
          429: 'registration_limit',
        }
        setError(
          'ra.auth.' + (messages[response.status] || 'registration_failed'),
        )
      } else if (verify) {
        onCancel()
        onLogin({ username: address, password: body.password })
      } else {
        setEmail(address)
        setSent(true)
        setRemaining(60)
      }
    } catch {
      setError('errors.network_error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthPanel key={sent} title={translate('ra.auth.registration_start')}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit(sent, new FormData(event.currentTarget))
        }}
      >
        <div role="status">
          {translate(
            sent ? 'ra.auth.registration_sent' : 'ra.auth.registration_intro',
          )}
        </div>
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '-9999px',
            width: 1,
            height: 1,
            overflow: 'hidden',
          }}
        >
          <input
            tabIndex={-1}
            autoComplete="off"
            name="website"
            defaultValue=""
          />
        </div>
        <label>
          {translate('ra.auth.registration_email')}
          <input
            required
            type="email"
            autoComplete="email"
            name="email"
            value={email}
            disabled={disabled || sent}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {sent && (
          <>
            <label>
              {translate('ra.auth.registration_code')}
              <input
                required
                autoFocus
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
              />
            </label>
            <label>
              {translate('ra.auth.password')}
              <input
                required
                type="password"
                autoComplete="new-password"
                name="password"
                minLength={12}
                aria-describedby="password-hint"
              />
            </label>
            <small id="password-hint">
              {translate('ra.auth.registration_password')}
            </small>
            <label>
              {translate('ra.auth.confirmPassword')}
              <input
                required
                type="password"
                autoComplete="new-password"
                name="confirmPassword"
              />
            </label>
          </>
        )}
        {error && <div role="alert">{translate(error)}</div>}
        <button type="submit" disabled={disabled}>
          {translate(
            sent
              ? 'ra.auth.registration_activate'
              : 'ra.auth.registration_send',
          )}
        </button>
        {sent && (
          <button
            type="button"
            disabled={disabled || remaining > 0}
            onClick={() => submit(false)}
          >
            {translate('ra.auth.registration_resend')}
            {remaining > 0 && ` (${remaining})`}
          </button>
        )}
        <button type="button" disabled={disabled} onClick={onCancel}>
          {translate('ra.auth.registration_back')}
        </button>
      </form>
    </AuthPanel>
  )
}

const PasswordReset = ({ onCancel, loading }) => {
  const translate = useTranslate()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const disabled = busy || loading

  const submit = async (event) => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const address = email.trim().toLowerCase()
    const body = { email: address }
    const website = fields.get('website')
    if (website) body.website = website
    if (sent) {
      body.code = fields.get('code')
      body.password = fields.get('password')
      if (body.password !== fields.get('confirmPassword')) {
        setError('ra.validation.passwordDoesNotMatch')
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(
        baseUrl('/auth/password/reset/' + (sent ? 'verify' : 'code')),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      )
      if (!response.ok) {
        const map = {
          400: 'registration_password',
          401: 'registration_invalid',
          429: 'registration_limit',
        }
        setError('ra.auth.' + (map[response.status] || 'registration_failed'))
      } else if (sent) {
        setDone(true)
      } else {
        setEmail(address)
        setSent(true)
      }
    } catch {
      setError('errors.network_error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthPanel title={translate('ra.auth.reset_password')}>
      {done ? (
        <>
          <div role="status">{translate('ra.auth.reset_done')}</div>
          <button type="button" onClick={onCancel}>
            {translate('ra.auth.registration_back')}
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <div role="status">
            {translate(sent ? 'ra.auth.reset_sent' : 'ra.auth.reset_intro')}
          </div>
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '-9999px',
              width: 1,
              height: 1,
              overflow: 'hidden',
            }}
          >
            <input
              tabIndex={-1}
              autoComplete="off"
              name="website"
              defaultValue=""
            />
          </div>
          <label>
            {translate('ra.auth.registration_email')}
            <input
              required
              type="email"
              autoComplete="email"
              name="email"
              value={email}
              disabled={disabled || sent}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {sent && (
            <>
              <label>
                {translate('ra.auth.registration_code')}
                <input
                  required
                  autoFocus
                  name="code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                />
              </label>
              <label>
                {translate('ra.auth.password')}
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  name="password"
                  minLength={12}
                />
              </label>
              <label>
                {translate('ra.auth.confirmPassword')}
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  name="confirmPassword"
                />
              </label>
            </>
          )}
          {error && <div role="alert">{translate(error)}</div>}
          <button type="submit" disabled={disabled}>
            {translate(
              sent ? 'ra.auth.reset_confirm' : 'ra.auth.registration_send',
            )}
          </button>
          <button type="button" disabled={disabled} onClick={onCancel}>
            {translate('ra.auth.registration_back')}
          </button>
        </form>
      )}
    </AuthPanel>
  )
}

const TwoFactorStep = ({
  challenge,
  username,
  loading,
  authError,
  onSubmit,
  onCancel,
}) => {
  const translate = useTranslate()
  const [code, setCode] = useState('')
  return (
    <AuthPanel title={translate('ra.auth.two_factor_title')}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (loading || !code.trim()) return
          onSubmit({ challenge, code: code.trim(), username })
        }}
      >
        <div role="status">
          {translate('ra.auth.two_factor_prompt', { username })}
        </div>
        <label>
          {translate('ra.auth.two_factor_code')}
          <input
            autoFocus
            required
            name="code"
            autoComplete="one-time-code"
            disabled={loading}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        {authError && <div role="alert">{translate(authError)}</div>}
        <button type="submit" disabled={loading}>
          {translate('ra.auth.two_factor_verify')}
        </button>
        <button type="button" disabled={loading} onClick={onCancel}>
          {translate('ra.auth.registration_back')}
        </button>
      </form>
    </AuthPanel>
  )
}

const FormLogin = ({
  loading,
  handleSubmit,
  authError,
  onClearError,
  twoFactor,
  onCancelTwoFactor,
}) => {
  const [step, setStep] = useState('account')
  const [username, setUsername] = useState('')
  const [error, setError] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const translate = useTranslate()
  const passwordStep = step === 'password'

  const changeStep = (next) => {
    setError(false)
    setShowPassword(false)
    onClearError?.()
    setStep(next)
  }

  const submit = (event) => {
    event.preventDefault()
    if (loading) return
    const fields = new FormData(event.currentTarget)
    if (!passwordStep) {
      const account = fields.get('username').trim()
      if (!account) return setError(true)
      setUsername(account)
      changeStep('password')
      return
    }
    const password = fields.get('password')
    if (!password) return setError(true)
    handleSubmit({ username, password })
  }

  if (twoFactor?.challenge) {
    return (
      <TwoFactorStep
        challenge={twoFactor.challenge}
        username={twoFactor.username || username}
        loading={loading}
        authError={authError}
        onSubmit={handleSubmit}
        onCancel={() => {
          onCancelTwoFactor?.()
          changeStep('account')
        }}
      />
    )
  }

  if (step === 'register') {
    return (
      <EmailRegistration
        onCancel={() => changeStep('account')}
        onLogin={handleSubmit}
        loading={loading}
      />
    )
  }

  if (step === 'reset') {
    return (
      <PasswordReset onCancel={() => changeStep('account')} loading={loading} />
    )
  }

  return (
    <AuthPanel
      key={step}
      title={translate(
        passwordStep ? 'ra.auth.sign_in' : 'ra.auth.welcome_back',
      )}
    >
      {!passwordStep && config.welcomeMessage && (
        <div dangerouslySetInnerHTML={{ __html: config.welcomeMessage }} />
      )}
      <form onSubmit={submit} noValidate>
        {passwordStep ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => changeStep('account')}
            >
              {username} · {translate('ra.auth.change_account')}
            </button>
            <input
              type="hidden"
              name="username"
              autoComplete="username"
              value={username}
            />
            <label>
              {translate('ra.auth.password')}
              <span className="oc-password-field">
                <input
                  autoFocus
                  required
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={loading}
                  aria-invalid={error || !!authError}
                  aria-describedby={authError ? 'oc-login-error' : undefined}
                  onChange={() => {
                    setError(false)
                    onClearError?.()
                  }}
                />
                <button
                  type="button"
                  className="oc-password-toggle"
                  aria-label={translate(
                    showPassword
                      ? 'ocarine.hidePassword'
                      : 'ocarine.showPassword',
                  )}
                  aria-pressed={showPassword}
                  disabled={loading}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? (
                    <RiEyeOffLine size={19} aria-hidden="true" />
                  ) : (
                    <RiEyeLine size={19} aria-hidden="true" />
                  )}
                </button>
              </span>
            </label>
          </>
        ) : (
          <label>
            {translate(
              config.emailRegistration
                ? 'ra.auth.username_or_email'
                : 'ra.auth.username',
            )}
            <input
              required
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              disabled={loading}
              aria-invalid={error}
              onChange={(event) => {
                setUsername(event.target.value)
                setError(false)
              }}
            />
          </label>
        )}
        {error && <div role="alert">{translate('ra.validation.required')}</div>}
        {!error && authError && (
          <div id="oc-login-error" role="alert">
            {translate(authError)}
          </div>
        )}
        <button type="submit" disabled={loading}>
          {loading ? (
            <span
              className="oc-signing-in"
              role="status"
              aria-label={translate('ra.auth.sign_in')}
            >
              <span />
              <span />
              <span />
              <span />
              <span />
            </span>
          ) : (
            translate(passwordStep ? 'ra.auth.sign_in' : 'ra.auth.continue')
          )}
        </button>
      </form>
      {!passwordStep && (
        <>
          {config.socialError && (
            <div role="alert">
              {config.socialSubject
                ? translate('ra.auth.social_unlinked', {
                    subject: config.socialSubject,
                  })
                : translate('ra.auth.sign_in_error')}
            </div>
          )}
          {!!config.socialProviders?.length && (
            <div className="oc-providers">
              <span>{translate('ra.auth.or')}</span>
              {config.socialProviders.map((provider) => {
                const Icon = provider === 'google' ? FcGoogle : FaApple
                return (
                  <a key={provider} href={baseUrl(`/auth/${provider}/start`)}>
                    <Icon aria-hidden="true" size={22} />
                    {translate(`ra.auth.sign_in_${provider}`)}
                  </a>
                )
              })}
            </div>
          )}
          {config.emailRegistration && (
            <div className="oc-register">
              {translate('ra.auth.no_account')}
              <button
                type="button"
                disabled={loading}
                onClick={() => changeStep('register')}
              >
                {translate('ra.auth.registration_start')}
              </button>
            </div>
          )}
          {config.passwordResetEnabled && (
            <div className="oc-register">
              <button
                type="button"
                disabled={loading}
                onClick={() => changeStep('reset')}
              >
                {translate('ra.auth.forgot_password')}
              </button>
            </div>
          )}
        </>
      )}
      <Notification />
    </AuthPanel>
  )
}

const FormSignUp = ({ loading, handleSubmit, validate }) => {
  const translate = useTranslate()

  return (
    <main className="oc-auth">
      <AuthPanel title={translate('ra.auth.welcome1')}>
        <p className="oc-auth-subtitle">{translate('ra.auth.welcome2')}</p>
        <Form
          onSubmit={handleSubmit}
          validate={validate}
          render={({ handleSubmit }) => (
            <form onSubmit={handleSubmit} noValidate>
              <Field
                autoFocus
                name="username"
                autoComplete="username"
                component={renderInput}
                label={translate('ra.auth.username')}
                disabled={loading}
                spellCheck={false}
              />
              <Field
                name="password"
                type="password"
                autoComplete="new-password"
                component={renderInput}
                label={translate('ra.auth.password')}
                disabled={loading}
              />
              <Field
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                component={renderInput}
                label={translate('ra.auth.confirmPassword')}
                disabled={loading}
              />
              <button type="submit" disabled={loading}>
                {loading ? (
                  <span
                    className="oc-signing-in"
                    role="status"
                    aria-label={translate('ra.auth.buttonCreateAdmin')}
                  >
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </span>
                ) : (
                  translate('ra.auth.buttonCreateAdmin')
                )}
              </button>
            </form>
          )}
        />
        <Notification />
      </AuthPanel>
    </main>
  )
}

const Login = ({ location }) => {
  const [loading, setLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const [twoFactor, setTwoFactor] = useState(config.socialTwoFactor || null)
  const translate = useTranslate()
  const notify = useNotify()
  const login = useLogin()
  const dispatch = useDispatch()
  const checkAuth = useCheckAuth()
  const history = useHistory()

  // Signed-in users opening #/login go straight to the app;
  // replace keeps Back from bouncing.
  useEffect(() => {
    checkAuth({}, false)
      .then(() => history.replace('/'))
      .catch(() => {})
  }, [checkAuth, history])

  const handleSubmit = useCallback(
    (auth) => {
      setLoading(true)
      setAuthError('')
      dispatch(clearQueue())
      login(auth, location.state ? location.state.nextPathname : '/').catch(
        (error) => {
          if (error?.twoFactorRequired && error?.challenge) {
            setLoading(false)
            setTwoFactor({
              challenge: error.challenge,
              username: error.username || auth.username,
            })
            return
          }
          const message =
            typeof error === 'string'
              ? error
              : typeof error === 'undefined' || !error.message
                ? 'ra.auth.sign_in_error'
                : error.message
          setLoading(false)
          setAuthError(message)
          notify(message, 'warning')
        },
      )
    },
    [dispatch, login, notify, setLoading, location],
  )

  const validateLogin = useCallback(
    (values) => {
      const errors = {}
      if (!values.username) {
        errors.username = translate('ra.validation.required')
      }
      if (!values.password) {
        errors.password = translate('ra.validation.required')
      }
      return errors
    },
    [translate],
  )

  const validateSignup = useCallback(
    (values) => {
      const errors = validateLogin(values)
      const regex = /^\w+$/g
      if (values.username && !values.username.match(regex)) {
        errors.username = translate('ra.validation.invalidChars')
      }
      if (!values.confirmPassword) {
        errors.confirmPassword = translate('ra.validation.required')
      }
      if (values.confirmPassword !== values.password) {
        errors.confirmPassword = translate('ra.validation.passwordDoesNotMatch')
      }
      return errors
    },
    [translate, validateLogin],
  )

  if (config.firstTime) {
    return (
      <FormSignUp
        handleSubmit={handleSubmit}
        validate={validateSignup}
        loading={loading}
      />
    )
  }
  return (
    <main className="oc-auth">
      <FormLogin
        handleSubmit={handleSubmit}
        loading={loading}
        authError={authError}
        twoFactor={twoFactor}
        onCancelTwoFactor={() => setTwoFactor(null)}
        onClearError={() => setAuthError('')}
      />
    </main>
  )
}

Login.propTypes = {
  authProvider: PropTypes.func,
  previousRoute: PropTypes.string,
}

// We need to put the ThemeProvider decoration in another component
// Because otherwise the useStyles() hook used in Login won't get
// the right theme
const LoginWithTheme = (props) => {
  const theme = useCurrentTheme()
  const version = useVersion()

  return (
    <ThemeProvider theme={createMuiTheme(theme)}>
      <Login key={version} {...props} />
    </ThemeProvider>
  )
}

export default LoginWithTheme
